import { recordAudit } from '@/lib/audit';
import { errors } from '@/lib/errors';
import { getEmailRules } from '@/modules/email-rules';
import { storedTopicsSchema, topicsToKeep } from '@/modules/study';
import { loadContext } from '../context';
import { lockEditablePitch } from '../documents';
import {
  countRunsSince,
  currentVersions,
  insertClaims,
  insertRun,
  insertVersion,
  inTransaction,
  loadOwnPitch,
  loadRecipients,
  loadVersions,
  lockKey,
  lockOwnPitch,
  mayPitchTo,
  updatePitch,
  updateRun,
  type PitchRow,
} from '../queries';
import { DOC_KINDS } from '../schema';
import { PITCH_ON_HOLD } from '../types';
import { briefText, buildBrief, type Brief } from './brief';
import { judge } from './evaluate';
import { applyFixes } from './fix';
import { readPasted } from './read';
import {
  fixesSchema,
  MAX_OWN_CHARS,
  ownDraftSchema,
  problemsSchema,
  readShape,
  type OwnDraft,
  type OwnProblem,
} from './shape';
import { dropHeldDraft, holdDraft, loadHeldDraft } from './store';

/**
 * Taking in what the candidate's own AI wrote. All of it is untrusted text: it is validated,
 * laid out by the program and checked by rule, and no AI of ours ever reads it here. It becomes
 * a draft to review, or it is refused with the reasons. Nothing is ever sent.
 */

/** Tries to save in 24 hours, for all pitches together. Each costs us only a check by rule. */
export const OWN_SAVES_PER_DAY = 40;
const DAY_MS = 24 * 60 * 60 * 1000;

const NOT_FOUND = 'That pitch was not found.';
const NOT_WAITING = 'This pitch is not waiting for your AI.';
const STILL_READING =
  'Rolish is still reading about the company. It takes about a minute. Try again then.';

export type SaveResult =
  | { isSaved: true; notes: string[]; uncheckedCount: number }
  | {
      isSaved: false;
      problems: OwnProblem[];
      /** The draft is kept, so single sentences can be put right. */
      isHeld: boolean;
    };

export interface OwnSaveOptions {
  now?: Date;
  /** Leave out what is refused and keep the rest. The candidate's choice, never the AI's. */
  leaveOut?: boolean;
  /** Write over an earlier draft by their AI that nobody has changed since. */
  replaceExisting?: boolean;
}

/** The pitch, locked, if a draft by the candidate's AI may be put into it now. */
async function lockForOwnDraft(
  tx: Parameters<typeof lockOwnPitch>[0],
  userId: number,
  pitchId: number,
  replaceExisting: boolean,
): Promise<PitchRow> {
  const pitch = await lockOwnPitch(tx, userId, pitchId);
  if (!pitch) throw errors.notFound(NOT_FOUND);
  if (pitch.writer !== 'own_ai') {
    throw errors.conflict(
      'Rolish writes this pitch. To have your own AI write one, choose that when you start it.',
    );
  }
  if (pitch.status === 'drafting') {
    if (pitch.stage !== 'waiting') throw errors.conflict(STILL_READING);
    return pitch;
  }
  if (pitch.status === 'approved') {
    throw errors.conflict(
      'The person has approved this pitch, so it is not written over. They can change it in Rolish.',
    );
  }
  if (pitch.status !== 'needs_review') throw errors.conflict(NOT_WAITING);
  await lockEditablePitch(tx, userId, pitchId);
  const held = Object.values(currentVersions(await loadVersions(pitchId, tx)));
  if (held.some((version) => version.author !== 'own_ai')) {
    throw errors.conflict(
      'The person has changed the words of this pitch themselves, so it is not written over. They can edit it in Rolish.',
    );
  }
  if (!replaceExisting) {
    throw errors.conflict(
      'There is already a draft here. Ask the person, and call again with replace_existing set to true only if they agree.',
    );
  }
  return pitch;
}

async function settle(
  userId: number,
  pitchId: number,
  draft: OwnDraft,
  options: OwnSaveOptions,
): Promise<SaveResult> {
  const now = options.now ?? new Date();
  const pitch = await loadOwnPitch(userId, pitchId);
  const context = pitch && (await loadContext(pitch));
  if (!pitch || !context) throw errors.notFound(NOT_FOUND);
  const judged = judge(draft, {
    context,
    tier: pitch.sizeTier,
    recipients: await loadRecipients(pitchId),
    rules: await getEmailRules(userId),
    now,
    leaveOut: options.leaveOut ?? false,
  });
  return inTransaction(async (tx) => {
    const fresh = await lockForOwnDraft(tx, userId, pitchId, options.replaceExisting ?? false);
    if (judged.problems.length > 0) {
      await holdDraft(tx, pitchId, draft, judged.problems, now);
      return { isSaved: false, problems: judged.problems, isHeld: true };
    }
    if (!(await mayPitchTo(tx, pitchId))) throw errors.conflict(PITCH_ON_HOLD);
    const versions = currentVersions(await loadVersions(pitchId, tx));
    const uncheckedOf = (kind: (typeof DOC_KINDS)[number]) => [
      ...new Set(judged.unchecked.filter((unit) => unit.doc === kind).map((unit) => unit.text)),
    ];
    for (const kind of DOC_KINDS) {
      const versionId = await insertVersion(tx, {
        pitchId,
        kind,
        versionNo: (versions[kind]?.versionNo ?? 0) + 1,
        author: 'own_ai',
        title: judged.docs[kind].title,
        body: judged.docs[kind].body,
        uncheckedSentences: uncheckedOf(kind),
        checkedAt: now,
        createdAt: now,
      });
      await insertClaims(
        tx,
        pitchId,
        versionId,
        judged.claims.filter((claim) => claim.doc === kind),
        now,
      );
    }
    const topics = storedTopicsSchema.parse(fresh.studyTopics);
    const wantedAt = topics?.weighed.findIndex((topic) => topic.title === fresh.wantedTopic) ?? -1;
    await updatePitch(tx, pitchId, {
      status: 'needs_review',
      stage: 'done',
      failure: null,
      ownPages: judged.ownPages,
      studyTopics:
        topics && wantedAt >= 0
          ? { ...topics, picked: wantedAt }
          : draft.topics
            ? topicsToKeep(draft.topics)
            : null,
      wantedTopic: null,
    });
    await dropHeldDraft(tx, pitchId);
    await recordAudit(
      {
        actorUserId: userId,
        action: 'pitch.own_draft_saved',
        subjectType: 'pitch',
        subjectId: pitchId,
      },
      tx,
    );
    return {
      isSaved: true,
      notes: judged.notes,
      uncheckedCount: DOC_KINDS.reduce((sum, kind) => sum + uncheckedOf(kind).length, 0),
    };
  });
}

/** Counted before anything is read, so a bad answer uses up a try as well. */
async function countTry(userId: number, pitchId: number, options: OwnSaveOptions): Promise<void> {
  const now = options.now ?? new Date();
  await inTransaction(async (tx) => {
    await lockForOwnDraft(tx, userId, pitchId, options.replaceExisting ?? false);
    await lockKey(tx, `pitch-runs:${userId}`);
    const used = await countRunsSince(tx, userId, ['own_save'], new Date(now.getTime() - DAY_MS));
    if (used >= OWN_SAVES_PER_DAY) {
      throw errors.rateLimited(
        `Drafts were handed in ${OWN_SAVES_PER_DAY} times in the last 24 hours, which is the limit. Try again tomorrow.`,
      );
    }
    const runId = await insertRun(tx, { pitchId, userId, kind: 'own_save', createdAt: now });
    await updateRun(tx, runId, { status: 'done', finishedAt: now });
  });
}

const isTooLong = (input: unknown) => (JSON.stringify(input) ?? '').length > MAX_OWN_CHARS;

/** A whole draft, as loose data. */
export async function saveOwnDraft(
  userId: number,
  pitchId: number,
  input: unknown,
  options: OwnSaveOptions = {},
): Promise<SaveResult> {
  await countTry(userId, pitchId, options);
  if (isTooLong(input)) throw errors.validation('That is longer than a pitch can be.');
  const { draft, problems } = readShape(input);
  if (!draft) return { isSaved: false, problems, isHeld: false };
  return settle(userId, pitchId, draft, options);
}

/** New words for single sentences of the draft that was refused. */
export async function fixOwnDraft(
  userId: number,
  pitchId: number,
  input: unknown,
  options: OwnSaveOptions = {},
): Promise<SaveResult> {
  await countTry(userId, pitchId, options);
  const fixes = fixesSchema.safeParse(input);
  if (!fixes.success || isTooLong(input)) {
    throw errors.validation(
      'Give a list of fixes, each with "old" and "new", and with "sourceId" and "quote" for a fact.',
    );
  }
  const held = await loadHeldDraft(pitchId);
  const stored = ownDraftSchema.safeParse(held?.draft);
  if (!stored.success) {
    throw errors.conflict('There is no refused draft to put right. Hand in the whole draft.');
  }
  const applied = applyFixes(stored.data, fixes.data);
  const { draft, problems } = readShape(applied.value);
  if (!draft) return { isSaved: false, problems, isHeld: true };
  const result = await settle(userId, pitchId, draft, options);
  // A fix that hit nothing matters only while something is still refused.
  return result.isSaved
    ? result
    : { ...result, problems: [...applied.problems, ...result.problems] };
}

/** What the candidate pasted: a whole draft, or the fixes that were asked for. */
export async function pasteOwnDraft(
  userId: number,
  pitchId: number,
  text: unknown,
  options: OwnSaveOptions = {},
): Promise<SaveResult> {
  const read = readPasted(text);
  if ('error' in read) throw errors.validation(read.error);
  const value = read.value as Record<string, unknown>;
  return Array.isArray(value.fixes)
    ? fixOwnDraft(userId, pitchId, value.fixes, options)
    : saveOwnDraft(userId, pitchId, value, options);
}

/** The candidate keeps the refused draft without the sentences that were refused. */
export async function keepTheRest(
  userId: number,
  pitchId: number,
  options: { now?: Date } = {},
): Promise<SaveResult> {
  await countTry(userId, pitchId, options);
  const stored = ownDraftSchema.safeParse((await loadHeldDraft(pitchId))?.draft);
  if (!stored.success) throw errors.conflict('There is no draft to keep the rest of.');
  return settle(userId, pitchId, stored.data, { ...options, leaveOut: true });
}

export interface HeldDraft {
  problems: OwnProblem[];
  updatedAt: Date;
}

/** What is wrong with the last draft that was not saved. Null: there is none, or not theirs. */
export async function getOwnProblems(userId: number, pitchId: number): Promise<HeldDraft | null> {
  if (!(await loadOwnPitch(userId, pitchId))) return null;
  const held = await loadHeldDraft(pitchId);
  return held && { problems: problemsSchema.parse(held.problems), updatedAt: held.updatedAt };
}

/** The brief for one waiting pitch, as data and as one text to paste. */
export async function getOwnBrief(
  userId: number,
  pitchId: number,
): Promise<{ brief: Brief; text: string }> {
  const pitch = await loadOwnPitch(userId, pitchId);
  if (!pitch) throw errors.notFound(NOT_FOUND);
  if (pitch.writer !== 'own_ai') {
    throw errors.conflict('Rolish writes this pitch, so there is no brief for another AI.');
  }
  if (pitch.status === 'drafting' && pitch.stage !== 'waiting')
    throw errors.conflict(STILL_READING);
  if (pitch.status === 'failed') throw errors.conflict(NOT_WAITING);
  if (!(await inTransaction((tx) => mayPitchTo(tx, pitchId)))) throw errors.conflict(PITCH_ON_HOLD);
  const context = await loadContext(pitch);
  if (!context) throw errors.conflict('This role or your profile is no longer available.');
  const brief = buildBrief(context, pitch, await getEmailRules(userId));
  return { brief, text: briefText(brief) };
}
