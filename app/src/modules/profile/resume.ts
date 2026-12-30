import { isAccountOpen } from '@/modules/account-deletion';
import { randomBytes } from 'node:crypto';
import { recordAudit } from '@/lib/audit';
import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db';
import { errors } from '@/lib/errors';
import { enqueue } from '@/lib/jobs/queue';
import { getLogger } from '@/lib/logger';
import { openResumeFile } from '@/modules/preview/resume';
import { LlmError } from '@/ports/llm';
import { getPorts } from '@/ports/registry';
import { toResumeDraft } from './draft';
import { readLinkedInExport } from './linkedin';
import { PARSE_RESUME_PDF_PROMPT, PARSE_RESUME_SYSTEM, PARSE_RESUME_TEXT_PROMPT } from './prompts';
import {
  countResumeFilesSince,
  discardPendingResumeFiles,
  getOwnResumeFile,
  getPendingResumeFile,
  getResumeFile,
  hasConfirmedProfile,
  insertResumeFile,
  lockForUser,
  updateResumeParse,
} from './queries';
import type { ResumeSource } from './schema';
import {
  LIMITS,
  aiPdfResumeSchema,
  aiResumeSchema,
  checkProgressSchema,
  resumeDraftSchema,
  type CheckProgress,
  type ResumeDraft,
} from './types';

/** Taking in a resume, reading it with the AI in the background, and who may see it. */

export const PARSE_RESUME_JOB = 'profile.parse_resume';
const DAY_MS = 24 * 60 * 60 * 1000;
const PARSE_MAX_OUTPUT_TOKENS = 16_000;
/**
 * One attempt of the reading job. The AI adapter gives up by itself well inside this
 * (three tries of a minute each plus waits), so only a truly stuck attempt reaches it.
 */
export const PARSE_RESUME_TIMEOUT_MS = 5 * 60 * 1000;

class ResumeReadStopped extends Error {
  constructor() {
    super('Reading the resume was stopped.');
    this.name = 'ResumeReadStopped';
  }
}

/** What each kind of resume is stored and handed back as. */
const KEPT_AS = {
  pdf: { extension: 'pdf', contentType: 'application/pdf' },
  docx: {
    extension: 'docx',
    contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  },
  text: { extension: 'txt', contentType: 'text/plain; charset=utf-8' },
  linkedin: { extension: 'txt', contentType: 'text/plain; charset=utf-8' },
} as const satisfies Record<ResumeSource, object>;

export type OnboardingState =
  | { stage: 'start'; hasProfile: boolean }
  | { stage: 'reading'; hasProfile: boolean; resumeFileId: number; since: Date }
  | {
      stage: 'review';
      hasProfile: boolean;
      resumeFileId: number;
      source: ResumeSource;
      draft: ResumeDraft;
      /** How far they got the last time, if they had begun to check it. */
      progress: CheckProgress | null;
    }
  | {
      stage: 'unreadable' | 'failed';
      hasProfile: boolean;
      resumeFileId: number;
      source: ResumeSource;
      /** The day's AI work was used up, so trying again before tomorrow would not help. */
      isSpent?: boolean;
    };

const newKey = (userId: number, extension: 'pdf' | 'docx' | 'txt') =>
  `resumes/${userId}/${randomBytes(16).toString('hex')}.${extension}`;

async function removeFiles(keys: string[]): Promise<void> {
  const { storage } = getPorts();
  for (const key of keys) {
    try {
      await storage.remove(key);
    } catch (error) {
      // The row is already marked deleted; a leftover file is unreachable.
      getLogger().warn('resume.file_not_removed', { err: error });
    }
  }
}

/**
 * False when the AI is switched off (`LLM_ADAPTER=off`, the production default until a
 * provider is chosen). Screens then offer typing the profile in and no resume is taken.
 */
export function isResumeReadingOn(): boolean {
  return getConfig().adapters.llm !== 'off';
}

/**
 * Keep what was given as the person's waiting resume. `text`: its words, where they are already
 * known and the file is not text itself. `draft` is there when it is already read.
 */
async function store(
  userId: number,
  source: ResumeSource,
  bytes: Uint8Array,
  {
    text,
    draft,
    again,
  }: {
    text?: string;
    draft?: ResumeDraft;
    /** The one that is read once more. It must still be the one that waits, and not be read yet. */
    again?: number;
  } = {},
): Promise<number> {
  const since = new Date(Date.now() - DAY_MS);
  const overLimit = () =>
    errors.rateLimited('You have added a lot of resumes today. Try again tomorrow.');
  // A first look, to turn most extra requests away before storing anything.
  if ((await countResumeFilesSince(userId, since)) >= LIMITS.resumesPerDay) throw overLimit();

  const { extension, contentType } = KEPT_AS[source];
  const storageKey = newKey(userId, extension);
  const textStorageKey =
    text !== undefined ? newKey(userId, 'txt') : extension === 'txt' ? storageKey : null;
  const newKeys = textStorageKey ? [...new Set([storageKey, textStorageKey])] : [storageKey];
  const { storage } = getPorts();
  let resumeFileId: number;
  let replacedKeys: string[];
  try {
    await storage.put(storageKey, bytes, { contentType });
    if (text !== undefined && textStorageKey) {
      await storage.put(textStorageKey, new TextEncoder().encode(text), {
        contentType: KEPT_AS.text.contentType,
      });
    }
    // The count that decides, the replacing of the waiting resume and the new row happen
    // together under a per-candidate lock, so requests arriving at once cannot all pass.
    ({ resumeFileId, replacedKeys } = await getDb().transaction(async (tx) => {
      await lockForUser(tx, 'resume', userId);
      if ((await countResumeFilesSince(userId, since, tx)) >= LIMITS.resumesPerDay) {
        throw overLimit();
      }
      if (again !== undefined) {
        const waiting = await getPendingResumeFile(userId, tx);
        if (waiting?.id !== again || waiting.parseStatus !== 'failed')
          throw errors.conflict(MOVED_ON);
      }
      const replaced = await discardPendingResumeFiles(userId, tx);
      const id = await insertResumeFile(
        {
          userId,
          source,
          storageKey,
          textStorageKey,
          byteSize: bytes.length,
          ...(draft ? { parseStatus: 'parsed', parsedDraft: draft, parsedAt: new Date() } : {}),
        },
        tx,
      );
      return { resumeFileId: id, replacedKeys: replaced };
    }));
  } catch (error) {
    await removeFiles(newKeys);
    throw error;
  }
  await removeFiles(replacedKeys);
  await recordAudit({
    actorUserId: userId,
    action: 'resume.submitted',
    subjectType: 'resume_file',
    subjectId: resumeFileId,
    detail: { source, bytes: bytes.length },
  });
  return resumeFileId;
}

function assertReadingOn(): void {
  if (!isResumeReadingOn()) {
    throw errors.conflict(
      'Reading resumes is switched off right now. Type your profile in instead.',
    );
  }
}

async function submit(
  userId: number,
  source: ResumeSource,
  bytes: Uint8Array,
  text?: string,
  again?: number,
): Promise<{ resumeFileId: number }> {
  assertReadingOn();
  const resumeFileId = await store(userId, source, bytes, {
    ...(text === undefined ? {} : { text }),
    ...(again === undefined ? {} : { again }),
  });
  // The job carries only the id: resume content never sits in the queue.
  await enqueue(PARSE_RESUME_JOB, { resumeFileId }, { maxAttempts: 2 });
  return { resumeFileId };
}

/**
 * A person's own LinkedIn export, read here and now by plain rules: it works with the AI off,
 * and ends at the same check as any resume. Only the lines the draft was read from are kept.
 */
export async function submitLinkedInExport(
  userId: number,
  files: Uint8Array[],
): Promise<{ resumeFileId: number }> {
  const { reading, text } = readLinkedInExport(files);
  const kept = text.slice(0, LIMITS.resumeTextMaxChars);
  const draft = toResumeDraft(reading, kept);
  if (!draft) throw errors.validation('That export has no name, job, school or skill in it.');
  return {
    resumeFileId: await store(userId, 'linkedin', new TextEncoder().encode(kept), {
      draft: resumeDraftSchema.parse(draft),
    }),
  };
}

export async function submitResumeText(
  userId: number,
  text: string,
): Promise<{ resumeFileId: number }> {
  const cleaned = text
    .replace(/\r\n?/g, '\n')
    .replace(/\u0000/g, '')
    .trim();
  if (cleaned.length < LIMITS.resumeTextMinChars) {
    throw errors.validation('That is too short to be a resume. Paste the whole thing.');
  }
  if (cleaned.length > LIMITS.resumeTextMaxChars) {
    throw errors.validation('That is too long. Paste the resume only, up to 50,000 characters.');
  }
  return submit(userId, 'text', new TextEncoder().encode(cleaned));
}

/**
 * A resume as a file: a PDF or a Word file (.docx). What it is and whether it can be opened is
 * found out here, by the reader the public preview uses too, never by its name or declared type.
 * Only the words of a Word file go on to be read; the file itself stays in our storage.
 */
export async function submitResumeFile(
  userId: number,
  bytes: Uint8Array,
): Promise<{ resumeFileId: number }> {
  if (bytes.length > LIMITS.resumeFileBytes) {
    throw errors.validation('That file is over 5 MB. Add a smaller one, or paste the text.');
  }
  assertReadingOn();
  const file = await openResumeFile(bytes);
  // A PDF without words may be a scan, which the reading may still make out from the page itself.
  if (file.kind === 'pdf') return submit(userId, 'pdf', bytes);
  const text = file.lines
    .join('\n')
    .replace(/\u0000/g, '')
    .trim();
  if (text.length < LIMITS.resumeTextMinChars) {
    throw errors.validation(
      'We found only a few words in that file, too few for a resume. Add the whole resume, or paste its text.',
    );
  }
  if (text.length > LIMITS.resumeTextMaxChars) {
    throw errors.validation('That file is longer than a resume. Add the resume only.');
  }
  return submit(userId, 'docx', bytes, text);
}

const MOVED_ON = 'This resume is not waiting any more. Reload the page.';

/**
 * Read the resume that did not work once more, without asking for the file again. It counts as
 * one more resume of the day, so trying again cannot be repeated without end, and each reading
 * keeps its own record.
 */
export async function retryResume(userId: number): Promise<{ resumeFileId: number }> {
  const file = await getPendingResumeFile(userId);
  if (file?.parseStatus !== 'failed') throw errors.conflict(MOVED_ON);
  const { storage } = getPorts();
  const bytes = await storage.get(file.storageKey);
  const words =
    file.source === 'docx' && file.textStorageKey ? await storage.get(file.textStorageKey) : null;
  if (!bytes || (file.source === 'docx' && !words))
    throw errors.conflict('We could not find that file any more. Add it again.');
  return submit(
    userId,
    file.source,
    bytes,
    words ? new TextDecoder().decode(words) : undefined,
    file.id,
  );
}

/**
 * The background job: read one resume with the AI and save the draft.
 * Safe to run again: it does nothing once the resume has an outcome. It records a
 * failure instead of throwing, so a retry cannot spend on the same resume twice.
 */
export async function parseResumeFile(
  resumeFileId: number,
  options: { signal?: AbortSignal } = {},
): Promise<void> {
  // Told to stop (time limit passed, or another worker now holds the job): this attempt
  // must not write anything more. Throwing leaves the outcome to the attempt that owns it.
  const stopIfAborted = () => {
    if (options.signal?.aborted) throw new ResumeReadStopped();
  };
  stopIfAborted();
  const file = await getResumeFile(resumeFileId);
  if (!file || file.confirmedAt) return;
  if (file.parseStatus !== 'queued' && file.parseStatus !== 'parsing') return;
  await updateResumeParse(file.id, { parseStatus: 'parsing' });

  const { llm, storage } = getPorts();
  try {
    // A Word file is read from its words, taken out when it came in.
    const bytes = await storage.get(
      file.source === 'docx' ? (file.textStorageKey ?? '') : file.storageKey,
    );
    if (!bytes) {
      await updateResumeParse(file.id, { parseStatus: 'failed', parseError: 'missing_file' });
      return;
    }

    let draft: ResumeDraft | null;
    let textStorageKey: string | undefined;
    if (file.source !== 'pdf') {
      const resumeText = new TextDecoder().decode(bytes);
      const read = await llm.generateStructured({
        task: 'profile.parse_resume',
        system: PARSE_RESUME_SYSTEM,
        prompt: PARSE_RESUME_TEXT_PROMPT,
        data: [{ label: 'resume', text: resumeText }],
        schema: aiResumeSchema,
        maxOutputTokens: PARSE_MAX_OUTPUT_TOKENS,
      });
      stopIfAborted();
      draft = toResumeDraft(read, resumeText);
    } else {
      const read = await llm.readPdf({
        task: 'profile.parse_resume_pdf',
        system: PARSE_RESUME_SYSTEM,
        prompt: PARSE_RESUME_PDF_PROMPT,
        schema: aiPdfResumeSchema,
        pdf: bytes,
        maxOutputTokens: PARSE_MAX_OUTPUT_TOKENS,
      });
      stopIfAborted();
      const resumeText = read.resumeText.slice(0, LIMITS.resumeTextMaxChars);
      draft = toResumeDraft(read, resumeText);
      if (draft) {
        textStorageKey = newKey(file.userId, 'txt');
        await storage.put(textStorageKey, new TextEncoder().encode(resumeText), {
          contentType: 'text/plain; charset=utf-8',
        });
      }
    }

    if (!draft) {
      await updateResumeParse(file.id, { parseStatus: 'unreadable', parseError: 'no_content' });
      return;
    }
    const isKept = await updateResumeParse(file.id, {
      parseStatus: 'parsed',
      parseError: null,
      parsedDraft: resumeDraftSchema.parse(draft),
      parsedAt: new Date(),
      ...(textStorageKey ? { textStorageKey } : {}),
    });
    // The resume was discarded or the account deleted while it was being read. Looked at after
    // the key is on record: an account that closes later finds the file by that.
    if (textStorageKey && !(isKept && (await isAccountOpen(file.userId)))) {
      await storage.remove(textStorageKey);
    }
  } catch (error) {
    if (error instanceof ResumeReadStopped) throw error;
    const kind = error instanceof LlmError ? error.kind : 'internal';
    if (kind === 'internal') getLogger().error('resume.parse_failed', { resumeFileId, err: error });
    // A file the AI service will not accept (damaged, locked) is unreadable, not an outage.
    const unreadable = kind === 'rejected_input' && file.source === 'pdf';
    await updateResumeParse(file.id, {
      parseStatus: unreadable ? 'unreadable' : 'failed',
      parseError: kind,
    });
  }
}

/** Where the candidate is in setting up or replacing their profile. */
export async function getOnboardingState(userId: number): Promise<OnboardingState> {
  const [file, hasProfile] = await Promise.all([
    getPendingResumeFile(userId),
    hasConfirmedProfile(userId),
  ]);
  if (!file) return { stage: 'start', hasProfile };
  const base = { hasProfile, resumeFileId: file.id };
  if (file.parseStatus === 'queued' || file.parseStatus === 'parsing') {
    return { stage: 'reading', ...base, since: file.createdAt };
  }
  if (file.parseStatus === 'parsed') {
    const draft = resumeDraftSchema.safeParse(file.parsedDraft);
    if (draft.success) {
      const kept = checkProgressSchema.safeParse(
        (file.parsedDraft as { check?: unknown } | null)?.check,
      );
      return {
        stage: 'review',
        ...base,
        source: file.source,
        draft: draft.data,
        progress: kept.success ? kept.data : null,
      };
    }
    return { stage: 'failed', ...base, source: file.source };
  }
  const isSpent = file.parseError === 'over_budget';
  return { stage: file.parseStatus, ...base, source: file.source, ...(isSpent && { isSpent }) };
}

/** The words of the resume waiting to be checked, for its owner to compare with. */
export async function readPendingResumeText(
  userId: number,
  resumeFileId: number,
): Promise<string | null> {
  const file = await getOwnResumeFile(userId, resumeFileId);
  if (!file?.textStorageKey || file.confirmedAt) return null;
  const bytes = await getPorts().storage.get(file.textStorageKey);
  return bytes ? new TextDecoder().decode(bytes) : null;
}

/** Throw away the resume the candidate submitted but did not confirm, with its files. */
export async function discardPendingResume(userId: number): Promise<void> {
  await removeFiles(await discardPendingResumeFiles(userId));
}

/** The original file, for its owner only. Null for anyone else, so the caller answers 404. */
export async function readResumeFile(
  userId: number,
  resumeFileId: number,
): Promise<{ bytes: Uint8Array; contentType: string; fileName: string } | null> {
  const file = await getOwnResumeFile(userId, resumeFileId);
  if (!file) return null;
  const bytes = await getPorts().storage.get(file.storageKey);
  if (!bytes) return null;
  const { extension, contentType } = KEPT_AS[file.source];
  return { bytes, contentType, fileName: `resume.${extension}` };
}
