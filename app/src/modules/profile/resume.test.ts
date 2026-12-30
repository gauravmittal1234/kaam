import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FakeLlm } from '@/adapters/fakes/fake-llm';
import type { MemoryStorage } from '@/adapters/fakes/memory-storage';
import { resetConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import { registeredHandlers, runOnce } from '@/lib/jobs/worker';
import { createLogger } from '@/lib/logger';
import { writeZip } from '@/lib/zip';
import { LlmError } from '@/ports/llm';
import { overridePorts, resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { FICTIONAL_AI_RESUME, FICTIONAL_RESUME_TEXT } from '@/test/fixtures/resume';
import { makePdf } from '@/test/pdf';
import { useTestPorts } from '@/test/ports';
import { createTestUser } from '@/test/users';
import './jobs';
import { LIMITS } from './types';
import {
  PARSE_RESUME_JOB,
  discardPendingResume,
  getOnboardingState,
  isResumeReadingOn,
  parseResumeFile,
  readPendingResumeText,
  readResumeFile,
  retryResume,
  submitResumeFile,
  submitResumeText,
} from './resume';

const pool = getPool();
let llm: FakeLlm;
let storage: MemoryStorage;
let userId: number;

beforeEach(async () => {
  await resetDatabase();
  ({ llm, storage } = useTestPorts());
  userId = await createTestUser('asha');
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

const docx = (lines: string[]) =>
  writeZip([
    {
      name: 'word/document.xml',
      content: `<w:document><w:body>${lines
        .map((line) => `<w:p><w:r><w:t>${line.replace(/&/g, '&amp;')}</w:t></w:r></w:p>`)
        .join('')}</w:body></w:document>`,
    },
  ]);

const row = async (id: number) =>
  (await pool.query('SELECT * FROM resume_files WHERE id = $1', [id])).rows[0] as Record<
    string,
    unknown
  >;

describe('submitting a resume', () => {
  it('says resume reading is on by default', () => {
    expect(isResumeReadingOn()).toBe(true);
  });

  it('stores pasted text, records it as queued and queues a job that carries only the id', async () => {
    const { resumeFileId } = await submitResumeText(userId, FICTIONAL_RESUME_TEXT);
    const saved = await row(resumeFileId);
    expect(saved).toMatchObject({ user_id: userId, source: 'text', parse_status: 'queued' });
    const key = saved.storage_key as string;
    expect(key).toMatch(new RegExp(`^resumes/${userId}/[a-f0-9]{32}\\.txt$`));
    expect(new TextDecoder().decode((await storage.get(key)) as Uint8Array)).toBe(
      FICTIONAL_RESUME_TEXT,
    );
    const jobs = await pool.query('SELECT kind, payload FROM jobs');
    expect(jobs.rows).toEqual([{ kind: PARSE_RESUME_JOB, payload: { resumeFileId } }]);
    expect(await getOnboardingState(userId)).toMatchObject({ stage: 'reading', resumeFileId });
  });

  it('refuses pasted text that is too short or too long', async () => {
    await expect(submitResumeText(userId, 'too short')).rejects.toMatchObject({
      code: 'validation',
    });
    await expect(submitResumeText(userId, 'x'.repeat(50_001))).rejects.toMatchObject({
      code: 'validation',
    });
    expect(storage.files.size).toBe(0);
  });

  it('accepts a PDF by what is in it, and says plainly what is wrong with other files', async () => {
    const pdf = makePdf(['Asha Sample']);
    const { resumeFileId } = await submitResumeFile(userId, pdf);
    expect(await row(resumeFileId)).toMatchObject({ source: 'pdf', byte_size: pdf.length });

    const huge = new Uint8Array(5 * 1024 * 1024 + 1);
    huge.set(pdf);
    for (const [bytes, message] of [
      [new TextEncoder().encode('<html>not a pdf</html>'), 'PDF or a Word file (.docx)'],
      [new Uint8Array(0), 'PDF or a Word file (.docx)'],
      [new TextEncoder().encode('%PDF-1.7 and nothing of the kind'), 'could not open that PDF'],
      [huge, 'over 5 MB'],
      [writeZip([{ name: 'a.txt', content: 'x' }]), 'could not open that Word file'],
      [docx(['Asha Sample']), 'only a few words'],
      // The old format is told apart, with how to save it as a new one.
      [new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1, 2]), 'choose File, then Save As'],
    ] as const)
      await expect(submitResumeFile(userId, bytes)).rejects.toMatchObject({
        code: 'validation',
        message: expect.stringContaining(message),
      });
    // What was refused left nothing behind, and the PDF is still the one waiting.
    expect(storage.files.size).toBe(1);
    expect(await getOnboardingState(userId)).toMatchObject({ resumeFileId });
  });

  it('keeps a Word file as it came, reads only its words, and gives the same file back', async () => {
    const word = docx(FICTIONAL_RESUME_TEXT.split('\n'));
    const { resumeFileId } = await submitResumeFile(userId, word);
    const saved = await row(resumeFileId);
    expect(saved).toMatchObject({ source: 'docx', byte_size: word.length });
    expect(saved.storage_key).toMatch(/\.docx$/);
    expect(saved.text_storage_key).toMatch(/\.txt$/);

    llm.script(FICTIONAL_AI_RESUME);
    await parseResumeFile(resumeFileId);
    // The file itself goes nowhere: only its words are read.
    expect(llm.requests).toHaveLength(1);
    expect(llm.requests[0]).toMatchObject({ kind: 'structured', task: 'profile.parse_resume' });
    expect(llm.requests[0]?.data?.[0]?.text).toContain('Cut checkout drop-off from 31% to 22%');
    const state = await getOnboardingState(userId);
    if (state.stage !== 'review') throw new Error(`stage was ${state.stage}`);
    expect(state.draft.experience[0]?.highlights[0]?.source).toContain('Cut checkout drop-off');
    expect(await readPendingResumeText(userId, resumeFileId)).toContain('Lantern Labs');
    const other = await createTestUser('ravi');
    expect(await readPendingResumeText(other, resumeFileId)).toBeNull();

    const back = await readResumeFile(userId, resumeFileId);
    expect(back?.fileName).toBe('resume.docx');
    expect(back?.contentType).toContain('wordprocessingml.document');
    expect(Buffer.from(back?.bytes ?? [])).toEqual(Buffer.from(word));

    // Taken back: the file and its words are both gone.
    await discardPendingResume(userId);
    expect(storage.files.size).toBe(0);
  });

  it('limits how many resumes one person can submit in a day', async () => {
    for (let i = 0; i < 10; i += 1) await submitResumeText(userId, FICTIONAL_RESUME_TEXT);
    await expect(submitResumeText(userId, FICTIONAL_RESUME_TEXT)).rejects.toMatchObject({
      code: 'rate_limited',
    });
    // Someone else is not affected.
    const other = await createTestUser('ravi');
    await submitResumeText(other, FICTIONAL_RESUME_TEXT);
  });

  it('replaces an earlier resume that was never confirmed, removing its file', async () => {
    const first = await submitResumeText(userId, FICTIONAL_RESUME_TEXT);
    const firstKey = (await row(first.resumeFileId)).storage_key as string;
    const second = await submitResumeText(userId, `${FICTIONAL_RESUME_TEXT}\nMore.`);
    expect((await row(first.resumeFileId)).deleted_at).not.toBeNull();
    expect(await storage.exists(firstKey)).toBe(false);
    expect(await getOnboardingState(userId)).toMatchObject({
      stage: 'reading',
      resumeFileId: second.resumeFileId,
    });
  });
});

describe('reading a resume with the AI', () => {
  it('turns pasted text into a draft for review, sending the resume only as fenced data', async () => {
    const { resumeFileId } = await submitResumeText(userId, FICTIONAL_RESUME_TEXT);
    llm.script(FICTIONAL_AI_RESUME);
    await parseResumeFile(resumeFileId);

    const request = llm.requests[0];
    expect(request).toMatchObject({ kind: 'structured', task: 'profile.parse_resume' });
    expect(request?.prompt).not.toContain('Asha');
    expect(request?.data).toEqual([{ label: 'resume', text: FICTIONAL_RESUME_TEXT }]);

    const state = await getOnboardingState(userId);
    expect(state.stage).toBe('review');
    if (state.stage !== 'review') throw new Error('unreachable');
    expect(state.draft.fullName?.value).toBe('Asha Sample');
    expect(state.draft.experience).toHaveLength(2);
    expect(state.draft.experience[0]?.highlights[0]?.source).toBe(
      'Cut checkout drop-off from 31% to 22% in two quarters.',
    );
    expect(await row(resumeFileId)).toMatchObject({ parse_status: 'parsed', parse_error: null });
  });

  it('reads a PDF, keeps the text the AI read from it and checks quotes against that text', async () => {
    const pdf = makePdf(FICTIONAL_RESUME_TEXT.split('\n'));
    const { resumeFileId } = await submitResumeFile(userId, pdf);
    llm.script({
      ...FICTIONAL_AI_RESUME,
      resumeText: FICTIONAL_RESUME_TEXT,
      skills: [{ name: 'Kubernetes', source: 'not in the resume at all' }],
    });
    await parseResumeFile(resumeFileId);

    expect(llm.requests[0]).toMatchObject({ kind: 'pdf', task: 'profile.parse_resume_pdf' });
    const saved = await row(resumeFileId);
    const textKey = saved.text_storage_key as string;
    expect(textKey).toMatch(/\.txt$/);
    expect(new TextDecoder().decode((await storage.get(textKey)) as Uint8Array)).toBe(
      FICTIONAL_RESUME_TEXT,
    );
    const state = await getOnboardingState(userId);
    if (state.stage !== 'review') throw new Error(`stage was ${state.stage}`);
    expect(state.draft.skills).toEqual([{ key: 'skill-0', name: 'Kubernetes', source: null }]);
  });

  it('leaves no text behind when the account is deleted while the PDF is being read', async () => {
    const { resumeFileId } = await submitResumeFile(
      userId,
      makePdf(FICTIONAL_RESUME_TEXT.split('\n')),
    );
    const kept: string[] = [];
    const put = storage.put.bind(storage);
    vi.spyOn(storage, 'put').mockImplementation(async (key, ...rest) => {
      // The account closes, and its rows go, just before the text is stored.
      await getPool().query('UPDATE users SET deleted_at = now() WHERE id = $1', [userId]);
      await getPool().query('DELETE FROM resume_files WHERE id = $1', [resumeFileId]);
      kept.push(key);
      return put(key, ...rest);
    });
    llm.script({ ...FICTIONAL_AI_RESUME, resumeText: FICTIONAL_RESUME_TEXT });
    await parseResumeFile(resumeFileId);
    expect(kept).toHaveLength(1);
    expect(await storage.exists(kept[0] as string)).toBe(false);
  });

  it('says so when nothing could be read, such as a scanned page', async () => {
    const { resumeFileId } = await submitResumeFile(userId, makePdf([]));
    llm.script({
      readable: false,
      resumeText: '',
      fullName: null,
      headline: null,
      location: null,
      summary: null,
      experience: [],
      education: [],
      skills: [],
    });
    await parseResumeFile(resumeFileId);
    expect(await getOnboardingState(userId)).toMatchObject({
      stage: 'unreadable',
      resumeFileId,
      source: 'pdf',
    });
  });

  it('treats a PDF the AI service rejects as unreadable', async () => {
    const { resumeFileId } = await submitResumeFile(userId, makePdf(['x']));
    llm.scriptError(new LlmError('rejected_input', 'status 400', 400));
    await parseResumeFile(resumeFileId);
    expect(await getOnboardingState(userId)).toMatchObject({ stage: 'unreadable' });
  });

  it('records a clear failed state when the AI is down, without throwing', async () => {
    const { resumeFileId } = await submitResumeText(userId, FICTIONAL_RESUME_TEXT);
    llm.scriptError(new LlmError('timeout', 'too slow'));
    await parseResumeFile(resumeFileId);
    expect(await row(resumeFileId)).toMatchObject({
      parse_status: 'failed',
      parse_error: 'timeout',
      parsed_draft: null,
    });
    expect(await getOnboardingState(userId)).toMatchObject({ stage: 'failed', resumeFileId });
  });

  it('says apart that the day’s AI work was used up', async () => {
    const { resumeFileId } = await submitResumeText(userId, FICTIONAL_RESUME_TEXT);
    llm.scriptError(new LlmError('over_budget', 'The AI limit for today has been reached.'));
    await parseResumeFile(resumeFileId);
    expect(await getOnboardingState(userId)).toMatchObject({ stage: 'failed', isSpent: true });
  });

  it('records a failed state when the AI answers in the wrong shape', async () => {
    const { resumeFileId } = await submitResumeText(userId, FICTIONAL_RESUME_TEXT);
    llm.script({ nonsense: true });
    await parseResumeFile(resumeFileId);
    expect(await row(resumeFileId)).toMatchObject({ parse_status: 'failed' });
  });

  it('does nothing the second time, so a retried job cannot spend twice', async () => {
    const { resumeFileId } = await submitResumeText(userId, FICTIONAL_RESUME_TEXT);
    llm.script(FICTIONAL_AI_RESUME);
    await parseResumeFile(resumeFileId);
    await parseResumeFile(resumeFileId);
    expect(llm.requests).toHaveLength(1);
  });

  it('does not start reading once it has been told to stop', async () => {
    const { resumeFileId } = await submitResumeText(userId, FICTIONAL_RESUME_TEXT);
    llm.script(FICTIONAL_AI_RESUME);
    await expect(parseResumeFile(resumeFileId, { signal: AbortSignal.abort() })).rejects.toThrow(
      /stopped/i,
    );
    expect(llm.requests).toHaveLength(0);
    expect(await row(resumeFileId)).toMatchObject({ parse_status: 'queued' });
  });

  it('does not save a reading that finished after it was told to stop', async () => {
    const { resumeFileId } = await submitResumeText(userId, FICTIONAL_RESUME_TEXT);
    const controller = new AbortController();
    overridePorts({
      llm: {
        ...llm,
        generateStructured: async () => {
          controller.abort();
          return FICTIONAL_AI_RESUME as never;
        },
      } as unknown as FakeLlm,
    });
    await expect(parseResumeFile(resumeFileId, { signal: controller.signal })).rejects.toThrow(
      /stopped/i,
    );
    // Left for the retry, which is the attempt that now owns the job.
    expect(await row(resumeFileId)).toMatchObject({ parse_status: 'parsing', parsed_draft: null });
  });

  it('gives the reading job a time limit longer than the slowest AI call', () => {
    expect(registeredHandlers()[PARSE_RESUME_JOB]?.timeoutMs).toBeGreaterThanOrEqual(4 * 60_000);
  });

  it('runs as a background job through the worker', async () => {
    const { resumeFileId } = await submitResumeText(userId, FICTIONAL_RESUME_TEXT);
    llm.script(FICTIONAL_AI_RESUME);
    const outcome = await runOnce({
      workerId: 'test',
      handlers: registeredHandlers(),
      logger: createLogger({ level: 'error', write: () => {} }),
    });
    expect(outcome).toBe('done');
    expect(await row(resumeFileId)).toMatchObject({ parse_status: 'parsed' });
  });
});

describe('trying again after a reading that did not work', () => {
  /** A resume whose reading ended in an outage. */
  async function failed(submit: () => Promise<{ resumeFileId: number }>): Promise<number> {
    const { resumeFileId } = await submit();
    llm.scriptError(new LlmError('timeout', 'too slow'));
    await parseResumeFile(resumeFileId);
    expect(await getOnboardingState(userId)).toMatchObject({ stage: 'failed', resumeFileId });
    return resumeFileId;
  }

  it('reads the same file again, without asking for it', async () => {
    const pdf = makePdf(['Asha Sample']);
    const first = await failed(() => submitResumeFile(userId, pdf));
    const { resumeFileId } = await retryResume(userId);
    expect(resumeFileId).not.toBe(first);
    expect(await getOnboardingState(userId)).toMatchObject({ stage: 'reading', resumeFileId });
    expect((await readResumeFile(userId, resumeFileId))?.bytes).toEqual(pdf);
    // The copy of the first go is gone.
    expect(storage.files.size).toBe(1);
  });

  it('keeps the words of a Word file, and reads them', async () => {
    await failed(() => submitResumeFile(userId, docx(FICTIONAL_RESUME_TEXT.split('\n'))));
    const { resumeFileId } = await retryResume(userId);
    llm.script(FICTIONAL_AI_RESUME);
    await parseResumeFile(resumeFileId);
    expect(await getOnboardingState(userId)).toMatchObject({ stage: 'review', source: 'docx' });
  });

  it('counts for the limit of the day, and keeps the file when that is reached', async () => {
    for (let made = 1; made < LIMITS.resumesPerDay; made += 1)
      await submitResumeText(userId, FICTIONAL_RESUME_TEXT);
    const last = await failed(() => submitResumeText(userId, FICTIONAL_RESUME_TEXT));
    await expect(retryResume(userId)).rejects.toMatchObject({ code: 'rate_limited' });
    expect(await getOnboardingState(userId)).toMatchObject({ stage: 'failed', resumeFileId: last });
    expect((await readResumeFile(userId, last))?.bytes.length).toBeGreaterThan(0);
  });

  it('starts one reading for two presses at once, and none for a resume that did not fail', async () => {
    await failed(() => submitResumeText(userId, FICTIONAL_RESUME_TEXT));
    const both = await Promise.allSettled([retryResume(userId), retryResume(userId)]);
    expect(both.map((each) => each.status).sort()).toEqual(['fulfilled', 'rejected']);
    await expect(retryResume(userId)).rejects.toMatchObject({ code: 'conflict' });
    await expect(retryResume(await createTestUser('ravi'))).rejects.toMatchObject({
      code: 'conflict',
    });
  });
});

describe('many submissions at the same moment', () => {
  it('holds the daily limit and leaves exactly one resume waiting', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: LIMITS.resumesPerDay + 4 }, () =>
        submitResumeText(userId, FICTIONAL_RESUME_TEXT),
      ),
    );
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(
      LIMITS.resumesPerDay,
    );
    for (const result of results) {
      if (result.status === 'rejected')
        expect(result.reason).toMatchObject({ code: 'rate_limited' });
    }
    const waiting = await pool.query(
      'SELECT storage_key FROM resume_files WHERE deleted_at IS NULL AND confirmed_at IS NULL',
    );
    expect(waiting.rows).toHaveLength(1);
    // Only the waiting resume's file is kept; refused and replaced ones are removed.
    expect([...storage.files.keys()]).toEqual([waiting.rows[0].storage_key]);
  });
});

describe('with the AI switched off', () => {
  beforeEach(() => {
    vi.stubEnv('LLM_ADAPTER', 'off');
    resetConfig();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    resetConfig();
  });

  it('says resume reading is off', () => {
    expect(isResumeReadingOn()).toBe(false);
  });

  it('takes in no resume, stores nothing and queues nothing', async () => {
    await expect(submitResumeText(userId, FICTIONAL_RESUME_TEXT)).rejects.toMatchObject({
      code: 'conflict',
      message: expect.stringMatching(/switched off/),
    });
    await expect(submitResumeFile(userId, makePdf(['Asha Sample']))).rejects.toMatchObject({
      code: 'conflict',
    });
    expect(storage.files.size).toBe(0);
    expect((await pool.query('SELECT id FROM resume_files')).rows).toHaveLength(0);
    expect((await pool.query('SELECT id FROM jobs')).rows).toHaveLength(0);
  });
});

describe('who can see a resume', () => {
  it('keeps one person\u2019s resume and draft away from another', async () => {
    const { resumeFileId } = await submitResumeText(userId, FICTIONAL_RESUME_TEXT);
    llm.script(FICTIONAL_AI_RESUME);
    await parseResumeFile(resumeFileId);
    const other = await createTestUser('ravi');

    expect(await getOnboardingState(other)).toEqual({ stage: 'start', hasProfile: false });
    expect(await readResumeFile(other, resumeFileId)).toBeNull();
    const mine = await readResumeFile(userId, resumeFileId);
    expect(mine?.contentType).toBe('text/plain; charset=utf-8');
    expect(mine?.fileName).toBe('resume.txt');
    expect(new TextDecoder().decode(mine?.bytes)).toBe(FICTIONAL_RESUME_TEXT);
  });

  it('lets the candidate throw away a resume that was not confirmed', async () => {
    const { resumeFileId } = await submitResumeText(userId, FICTIONAL_RESUME_TEXT);
    const other = await createTestUser('ravi');
    await discardPendingResume(other);
    expect((await row(resumeFileId)).deleted_at).toBeNull();
    await discardPendingResume(userId);
    expect((await row(resumeFileId)).deleted_at).not.toBeNull();
    expect(storage.files.size).toBe(0);
    expect(await getOnboardingState(userId)).toEqual({ stage: 'start', hasProfile: false });
    expect(await readResumeFile(userId, resumeFileId)).toBeNull();
  });
});
