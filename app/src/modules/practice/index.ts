/**
 * Practice interviews: one question at a time, said aloud or typed, then an honest look at each
 * answer. Only the person who practised ever sees any of it: no hiring team, nobody else.
 *
 * A recording is written down and let go within the request that brings it. It is never stored.
 * Other modules import from here only.
 */
import { z } from 'zod';
import { recordAudit } from '@/lib/audit';
import { getConfig } from '@/lib/config';
import { builderOn, inSqlTransaction, lockKey, type Sql } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { enqueueUnique } from '@/lib/jobs/queue';
import { readInput } from '@/lib/typed-text';
import { hasAiBudgetFor } from '@/modules/ai-spend';
import { guessRoleType } from '@/modules/funnel';
import type { RoleType } from '@/modules/funnel/rates';
import { takeOne, whyNoneLeft } from '@/modules/plans';
import { getPrep } from '@/modules/prep';
import { getConfirmedProfile, getPreferences } from '@/modules/profile';
import { bankFor, findInBank, type BankQuestion } from './bank';
import { choose, fromBank, fromPack, type Asked } from './choose';
import { hearAnswer } from './hear';
import { followUpFor } from './measure';
import {
  clearAnswer,
  correctAnswer,
  countAnswersSince,
  countAsked,
  countSessionsSince,
  deleteSession,
  dropOldReviews,
  insertQuestion,
  insertSession,
  listOwn,
  loadOwn,
  markSkipped,
  replaceAnswer,
  saveAnswer,
  setReviewing,
  type Given,
} from './queries';
import {
  ANSWERS_PER_DAY,
  BODY_MAX_CHARS,
  KINDS,
  READS_PER_SESSION,
  SESSIONS_PER_DAY,
  TYPED_MAX_CHARS,
  type PracticeAnswer,
  type PracticeSession,
} from './types';

export type { BankQuestion } from './bank';
export type { PracticeAnswer, PracticeSession } from './types';

export const PRACTICE_REVIEW_JOB = 'practice.review';
export const REVIEW_TASK = 'practice.review';
export const REVIEW_TRIES = 2;
const NOT_FOUND = 'That practice was not found.';
const DAY_MS = 24 * 60 * 60 * 1000;
const HISTORY = 30;

interface Clock {
  now?: Date;
}
const dayBefore = (now: Date) => new Date(now.getTime() - DAY_MS);

// --- who may -------------------------------------------------------------------------

export interface MayPractice {
  isAllowed: boolean;
  /** Practice interviews left in these 24 hours. */
  left: number;
  /** Why not, in words for the screen. */
  reason: string | null;
}

/**
 * Whether this person may start a practice interview now. Every start goes through here, so
 * a plan with fewer or more of them has one place to say so.
 */
export async function canPractice(
  userId: number,
  { now = new Date() }: Clock = {},
): Promise<MayPractice> {
  const [begun, noneLeft] = await Promise.all([
    countSessionsSince(userId, dayBefore(now)),
    whyNoneLeft({ userId }, 'practice_answer', { now }),
  ]);
  const may = mayPractice(begun);
  return may.isAllowed && noneLeft ? { ...may, isAllowed: false, reason: noneLeft } : may;
}
function mayPractice(begun: number): MayPractice {
  const left = Math.max(0, SESSIONS_PER_DAY - begun);
  return {
    isAllowed: left > 0,
    left,
    reason:
      left > 0
        ? null
        : `You have done ${SESSIONS_PER_DAY} practice interviews in the last 24 hours. Rest your voice and come back tomorrow.`,
  };
}

/** Without the AI a practice still runs by typing, and is measured by rules alone. */
export const canHearAnswers = (): boolean => getConfig().adapters.llm !== 'off';

// --- what can be asked -----------------------------------------------------------------

/** The kind of work they look for, from the titles they want, else from their latest job. */
export async function roleTypeOf(userId: number): Promise<RoleType | null> {
  const [preferences, profile] = await Promise.all([
    getPreferences(userId),
    getConfirmedProfile(userId),
  ]);
  return guessRoleType([
    ...preferences.roleTitles,
    ...(profile?.experience.slice(0, 1).map((job) => job.title) ?? []),
  ]);
}

export async function getBank(
  userId: number,
): Promise<{ roleType: RoleType | null; questions: BankQuestion[]; asked: Map<string, number> }> {
  const [roleType, asked] = await Promise.all([roleTypeOf(userId), countAsked(userId, null)]);
  return { roleType, questions: bankFor(roleType), asked };
}

// --- starting ------------------------------------------------------------------------

const idSchema = z.number().int().positive().max(2_147_483_647);
const startSchema = z.strictObject({
  prepId: idSchema.nullable().default(null),
  kind: z.enum(KINDS),
  count: z.union([z.literal(1), z.literal(3), z.literal(5), z.literal(8)]),
  isVoice: z.boolean(),
  /** One question of the bank, to practise by itself. */
  questionKey: z.string().max(80).nullable().default(null),
  /** One they were really asked, from their own notes. */
  ownQuestion: z.string().trim().min(5).max(500).nullable().default(null),
});

export async function startPractice(
  userId: number,
  input: unknown,
  { now = new Date() }: Clock = {},
): Promise<{ sessionId: number }> {
  const typed = readInput(startSchema, input);
  const noneLeft = await whyNoneLeft({ userId }, 'practice_answer', { now });
  if (noneLeft) throw errors.rateLimited(noneLeft);
  const [profile, prep, seen] = await Promise.all([
    getConfirmedProfile(userId),
    typed.prepId === null ? null : getPrep(userId, typed.prepId),
    countAsked(userId, typed.prepId),
  ]);
  if (typed.prepId !== null && !prep) throw errors.notFound('That preparation was not found.');
  const bank = bankFor(prep ? guessRoleType([prep.roleTitle]) : await roleTypeOf(userId));
  let questions: Asked[];
  if (typed.ownQuestion) {
    questions = [{ key: 'own', kind: 'behaviour', question: typed.ownQuestion, notes: [] }];
  } else if (typed.questionKey) {
    const one = findInBank(typed.questionKey);
    if (!one) throw errors.notFound('That question was not found.');
    questions = [fromBank(one, profile)];
  } else {
    const own = prep?.ready ? fromPack(prep.ready.pack, prep.companyName) : [];
    // A preparation has its own questions for every kind but notice and pay, which the bank adds.
    const spare = bank.filter(
      (question) => own.length === 0 || !own.some((asked) => asked.kind === question.kind),
    );
    questions = choose([...own, ...spare.map((question) => fromBank(question, profile))], {
      kind: typed.kind,
      count: typed.count,
      seen,
    });
  }
  const sessionId = await inSqlTransaction(async (tx) => {
    await lockKey(tx, `practice:${userId}`);
    const may = mayPractice(await countSessionsSince(userId, dayBefore(now), tx));
    if (!may.isAllowed) throw errors.rateLimited(may.reason ?? '');
    return insertSession(tx, {
      userId,
      prepId: prep?.id ?? null,
      companyName: prep?.companyName ?? null,
      roleTitle: prep?.roleTitle ?? null,
      kind: typed.kind,
      isVoice: typed.isVoice && canHearAnswers(),
      questions,
      now,
    });
  });
  await recordAudit({
    actorUserId: userId,
    action: 'practice.started',
    subjectType: 'practice_session',
    subjectId: sessionId,
    detail: { kind: typed.kind, questions: questions.length },
  });
  return { sessionId };
}

// --- answering -----------------------------------------------------------------------

export type Answer =
  { typed: string } | { bytes: Uint8Array; contentType: string; seconds: number };

async function own(userId: number, sessionId: number, tx?: Sql): Promise<PracticeSession> {
  const session = await loadOwn(userId, sessionId, tx);
  if (!session) throw errors.notFound(NOT_FOUND);
  return session;
}
function answerIn(session: PracticeSession, answerId: number): PracticeAnswer {
  const answer = session.answers.find((item) => item.id === answerId);
  if (!answer) throw errors.notFound('That question was not found.');
  return answer;
}

async function wordsFrom(userId: number, answer: Answer, now: Date): Promise<Given> {
  if ((await countAnswersSince(userId, dayBefore(now))) >= ANSWERS_PER_DAY) {
    throw errors.rateLimited(
      `You have given ${ANSWERS_PER_DAY} answers in the last 24 hours, which is the limit. Come back tomorrow.`,
    );
  }
  if ('typed' in answer) {
    const body = answer.typed.replace(/\u0000/g, '').trim();
    if (!body) throw errors.validation('Write an answer first, or skip the question.');
    if (body.length > TYPED_MAX_CHARS) {
      throw errors.validation(`Keep your answer under ${TYPED_MAX_CHARS} characters.`);
    }
    return { body, isSpoken: false, seconds: null };
  }
  const heard = await hearAnswer(answer);
  return { body: heard.text.slice(0, BODY_MAX_CHARS), isSpoken: true, seconds: heard.seconds };
}

/**
 * Take one answer. While the practice is open it moves on, sometimes with a short follow-up.
 * Afterwards it is another try at that question, and it alone is read again.
 */
export async function giveAnswer(
  userId: number,
  sessionId: number,
  answerId: number,
  answer: Answer,
  { now = new Date() }: Clock = {},
): Promise<PracticeSession> {
  const before = await own(userId, sessionId);
  const asked = answerIn(before, answerId);
  const isOpen = before.status === 'open';
  if (isOpen && asked.status !== 'waiting') {
    throw errors.conflict('You already answered this one. Reload to go on.');
  }
  if (!isOpen && !canReadAgain(before)) throw tooManyReads();
  // Before the sound is paid for. A practice that has begun can always be finished.
  const noneLeft = isOpen ? null : await whyNoneLeft({ userId }, 'practice_answer', { now });
  if (noneLeft) throw errors.rateLimited(noneLeft);
  const given = await wordsFrom(userId, answer, now);
  await inSqlTransaction(async (tx) => {
    await lockKey(tx, `practice:${userId}`);
    const reference = `practice:${answerId}${isOpen ? '' : ':again'}`;
    await takeOne(builderOn(tx), { userId }, 'practice_answer', reference, {
      now,
      mayGoOver: isOpen,
    });
    if (!isOpen) {
      const current = answerIn(await own(userId, sessionId, tx), answerId);
      await replaceAnswer(tx, sessionId, current, given, now);
      await setReviewing(tx, sessionId, now);
      return;
    }
    if (!(await saveAnswer(tx, answerId, given, now))) {
      throw errors.conflict('You already answered this one. Reload to go on.');
    }
    const question = asked.isFollowUp ? null : followUpFor({ kind: asked.kind, text: given.body });
    if (question) {
      await insertQuestion(tx, sessionId, {
        key: `${asked.key}:more`,
        kind: asked.kind,
        question,
        notes: asked.notes,
        position: asked.position,
        isFollowUp: true,
      });
    }
  });
  if (!isOpen) await queueReview(sessionId);
  return own(userId, sessionId);
}

export async function skipQuestion(
  userId: number,
  sessionId: number,
  answerId: number,
): Promise<PracticeSession> {
  const session = await own(userId, sessionId);
  if (session.status !== 'open') throw errors.conflict('This practice is finished.');
  await inSqlTransaction((tx) => markSkipped(tx, [answerIn(session, answerId).id]));
  return own(userId, sessionId);
}

// --- finishing and reading ---------------------------------------------------------------

const queueReview = (sessionId: number) =>
  enqueueUnique(PRACTICE_REVIEW_JOB, { sessionId }, { maxAttempts: REVIEW_TRIES });
export const canReadAgain = (session: PracticeSession): boolean =>
  session.status !== 'reviewing' && session.readCount < READS_PER_SESSION;
const tooManyReads = () =>
  errors.conflict('This practice has been read as often as it can be. Start a new one.');

/**
 * The end of a practice, early or not: what is left counts as skipped. With nothing answered
 * there is nothing to keep, so the practice goes.
 */
export async function finishPractice(
  userId: number,
  sessionId: number,
  { now = new Date() }: Clock = {},
): Promise<{ isKept: boolean }> {
  const isKept = await inSqlTransaction(async (tx) => {
    await lockKey(tx, `practice:${userId}`);
    const session = await own(userId, sessionId, tx);
    if (session.status !== 'open') return true;
    if (!session.answers.some((answer) => answer.status === 'answered')) {
      await deleteSession(tx, sessionId);
      return false;
    }
    await markSkipped(
      tx,
      session.answers.filter((answer) => answer.status === 'waiting').map(({ id }) => id),
    );
    await setReviewing(tx, sessionId, now);
    return true;
  });
  if (isKept) await queueReview(sessionId);
  return { isKept };
}

/** After it failed, or after words were corrected. */
export async function readAgain(
  userId: number,
  sessionId: number,
  { now = new Date() }: Clock = {},
): Promise<void> {
  if (!(await hasAiBudgetFor(REVIEW_TASK))) {
    throw errors.rateLimited(
      'Rolish has reached its limit for reading answers today. Try again tomorrow.',
    );
  }
  await inSqlTransaction(async (tx) => {
    await lockKey(tx, `practice:${userId}`);
    const session = await own(userId, sessionId, tx);
    if (session.status === 'open') throw errors.conflict('Finish this practice first.');
    if (!canReadAgain(session)) throw tooManyReads();
    await dropOldReviews(tx, sessionId);
    await setReviewing(tx, sessionId, now);
  });
  await queueReview(sessionId);
}

/** Put right what was written down wrongly. What was counted is counted again at once. */
export async function correctWords(
  userId: number,
  sessionId: number,
  answerId: number,
  input: unknown,
): Promise<void> {
  const words = readInput(
    z.string().trim().min(1, 'Write something, or delete this answer.').max(BODY_MAX_CHARS),
    input,
  );
  await inSqlTransaction(async (tx) => {
    const session = await own(userId, sessionId, tx);
    const answer = answerIn(session, answerId);
    if (session.status === 'open' || answer.status !== 'answered') {
      throw errors.conflict('There is nothing to correct here.');
    }
    if (answer.body !== words) await correctAnswer(tx, answer, words);
  });
}

/** Delete the words of one answer, every try at it included. */
export async function deleteAnswer(
  userId: number,
  sessionId: number,
  answerId: number,
): Promise<void> {
  await inSqlTransaction(async (tx) => {
    const session = await own(userId, sessionId, tx);
    await clearAnswer(tx, sessionId, answerIn(session, answerId));
  });
}

export async function deletePractice(userId: number, sessionId: number): Promise<void> {
  await inSqlTransaction(async (tx) => {
    await own(userId, sessionId, tx);
    await deleteSession(tx, sessionId);
  });
  await recordAudit({
    actorUserId: userId,
    action: 'practice.deleted',
    subjectType: 'practice_session',
    subjectId: sessionId,
  });
}

export const getPractice = (userId: number, sessionId: number): Promise<PracticeSession | null> =>
  loadOwn(userId, sessionId);

/** Newest first. */
export const listPractice = (userId: number): Promise<PracticeSession[]> =>
  listOwn(userId, HISTORY);
