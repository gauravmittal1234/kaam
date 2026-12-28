import { randomBytes } from 'node:crypto';
import { recordAudit } from '@/lib/audit';
import { getConfig } from '@/lib/config';
import { inSqlTransaction } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { enqueueUnique } from '@/lib/jobs/queue';
import { hasAiBudgetFor } from '@/modules/ai-spend';
import { audioKindOf, getConfirmedProfile, profileToForm, saveProfile } from '@/modules/profile';
import { getPorts } from '@/ports/registry';
import { addConfirmed } from './merge';
import {
  closeSet,
  countSetsSince,
  findByClientKey,
  insertAnswer,
  insertSet,
  listAnswers,
  loadOpenSet,
  lockPerson,
  startAgain,
  type AnswerRow,
} from './queries';
import {
  ANSWER_BYTES,
  MAX_SECONDS,
  SECONDS_SLACK,
  SETS_PER_DAY,
  TRIES,
  TYPED_MAX_CHARS,
  numberOf,
  type QuestionId,
} from './questions';
import { FOLDER, dropSound } from './sound';
import { confirmedSchema, spokenDraftSchema, type HeardAnswer, type SpokenState } from './types';

/**
 * Five answers on their way to a profile: taken in, waited for, decided on, or thrown away.
 * Nothing here enters the profile except through `confirmSpoken`, with what the person chose.
 */

export const SPOKEN_WRITE_JOB = 'spoken.write';
export const WRITE_TASK = 'spoken.write';
const DAY_MS = 24 * 60 * 60 * 1000;

export const isSpokenOn = (): boolean => getConfig().adapters.llm !== 'off';

const tooMany = () =>
  errors.rateLimited(
    'You have done this a few times today. Try again tomorrow, or fill your profile in by hand.',
  );

/** Asked before a large upload is read. The count that decides is made again under a lock. */
export async function assertMaySend(userId: number, now = new Date()): Promise<void> {
  if (!isSpokenOn()) throw errors.conflict('This is switched off right now. Fill it in by hand.');
  if ((await countSetsSince(userId, new Date(now.getTime() - DAY_MS))) >= SETS_PER_DAY) {
    throw tooMany();
  }
}

export type GivenAnswer =
  | { question: QuestionId; typed: string }
  | { question: QuestionId; bytes: Uint8Array; contentType: string; seconds: number };

type Prepared = Omit<AnswerRow, 'id'> & { bytes: Uint8Array | null };

function prepare(userId: number, answer: GivenAnswer): Prepared {
  const at = numberOf(answer.question);
  if ('typed' in answer) {
    const body = answer.typed.replace(/\u0000/g, '').trim();
    if (body.length > TYPED_MAX_CHARS) {
      throw errors.validation(
        `Answer ${at} is too long. Keep it under ${TYPED_MAX_CHARS} characters.`,
      );
    }
    const none = { storageKey: null, contentType: null, seconds: null, bytes: null };
    return { question: answer.question, body, isSpoken: false, ...none };
  }
  const kind = audioKindOf(answer.bytes, answer.contentType);
  if (!kind) {
    throw errors.validation(`Recording ${at} could not be used. Record it again, or type it.`);
  }
  if (answer.bytes.length > ANSWER_BYTES) {
    throw errors.validation(`Recording ${at} is too large. Record a shorter one.`);
  }
  // The length is the browser's word; what is really in the file is looked at before it is sent on.
  if (!(answer.seconds > 0 && answer.seconds <= MAX_SECONDS + SECONDS_SLACK)) {
    throw errors.validation(`Keep recording ${at} to ${MAX_SECONDS} seconds.`);
  }
  return {
    question: answer.question,
    storageKey: `${FOLDER}/${userId}/${randomBytes(16).toString('hex')}.${kind.extension}`,
    contentType: kind.contentType,
    seconds: Math.ceil(answer.seconds),
    body: null,
    isSpoken: true,
    bytes: answer.bytes,
  };
}

/** Take the answers in and have them written up. Sending the same set twice gives one. */
export async function sendAnswers(
  userId: number,
  input: { clientKey: string; answers: GivenAnswer[] },
  { now = new Date() }: { now?: Date } = {},
): Promise<{ setId: number }> {
  await assertCanStart(userId, input.clientKey, now);
  const answers = input.answers
    .map((answer) => prepare(userId, answer))
    .filter((answer) => answer.bytes !== null || answer.body !== '');
  if (answers.length === 0) throw errors.validation('Answer at least one question first.');
  // Before the person's try is counted: a spent day costs them nothing.
  if (!(await hasAiBudgetFor(WRITE_TASK))) {
    throw errors.rateLimited(
      'Rolish has reached its limit for reading answers today. Try again tomorrow, or fill it in by hand.',
    );
  }

  const { storage } = getPorts();
  const keys = answers.flatMap((answer) => answer.storageKey ?? []);
  let setId: number;
  let isNew = true;
  let replaced: string[] = [];
  try {
    for (const { storageKey, bytes, contentType } of answers) {
      if (storageKey && bytes) {
        await storage.put(storageKey, bytes, { contentType: contentType ?? undefined });
      }
    }
    setId = await inSqlTransaction(async (tx) => {
      await lockPerson(tx, userId);
      const twin = await findByClientKey(tx, userId, input.clientKey);
      if (twin !== null) {
        isNew = false;
        return twin;
      }
      if ((await countSetsSince(userId, new Date(now.getTime() - DAY_MS), tx)) >= SETS_PER_DAY) {
        throw tooMany();
      }
      const open = await loadOpenSet(userId, tx);
      if (open) replaced = await closeSet(tx, open.id, 'dropped');
      const id = await insertSet(tx, { userId, clientKey: input.clientKey, now });
      for (const { bytes: _bytes, ...answer } of answers) {
        await insertAnswer(tx, id, { ...answer, now });
      }
      return id;
    });
  } catch (error) {
    await dropSound(keys);
    throw error;
  }
  await dropSound(isNew ? replaced : keys);
  if (!isNew) return { setId };
  await enqueueUnique(SPOKEN_WRITE_JOB, { setId }, { maxAttempts: TRIES });
  await recordAudit({
    actorUserId: userId,
    action: 'spoken.sent',
    subjectType: 'spoken_set',
    subjectId: setId,
    detail: { answers: answers.length, spoken: keys.length },
  });
  return { setId };
}

/** The same set sent again is let through, even as the last of the day. */
async function assertCanStart(userId: number, clientKey: string, now: Date): Promise<void> {
  const twin = await inSqlTransaction((tx) => findByClientKey(tx, userId, clientKey));
  if (twin === null) await assertMaySend(userId, now);
}

const heardOf = (answers: AnswerRow[]): HeardAnswer[] =>
  answers.map(({ question, body, isSpoken }) => ({ question, text: body || null, isSpoken }));

export async function getSpokenState(
  userId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<SpokenState> {
  const set = await loadOpenSet(userId);
  if (!set) {
    const sent = await countSetsSince(userId, new Date(now.getTime() - DAY_MS));
    return { stage: 'start', setsLeft: Math.max(0, SETS_PER_DAY - sent) };
  }
  const answers = await listAnswers(set.id);
  if (set.status === 'writing') {
    // Heard means the sound is gone as well: that is what the screen says.
    return {
      stage: 'writing',
      since: set.createdAt,
      isHeard: answers.every((answer) => answer.storageKey === null),
    };
  }
  if (set.status === 'ready') {
    const draft = spokenDraftSchema.safeParse(set.draft);
    if (draft.success) return { stage: 'ready', draft: draft.data, answers: heardOf(answers) };
  }
  const failure = set.failure ?? 'service';
  return {
    stage: 'failed',
    failure,
    canRetry:
      (failure === 'service' || failure === 'limit') &&
      set.tryCount < TRIES &&
      answers.every((answer) => answer.body !== null || answer.storageKey !== null),
    answers: heardOf(answers),
  };
}

/** After a failure on our side: again with what is still there. */
export async function retrySpoken(userId: number): Promise<void> {
  const state = await getSpokenState(userId);
  if (state.stage !== 'failed' || !state.canRetry) {
    throw errors.conflict('Those recordings are deleted by now. Tell it again, or type it.');
  }
  const setId = await inSqlTransaction(async (tx) => {
    await lockPerson(tx, userId);
    const set = await loadOpenSet(userId, tx);
    if (set?.status !== 'failed') return null;
    await startAgain(tx, set.id);
    return set.id;
  });
  if (setId !== null) await enqueueUnique(SPOKEN_WRITE_JOB, { setId }, { maxAttempts: TRIES });
}

/** Throw it all away: sound, words and lines. The profile stays as it is. */
export async function dropSpoken(userId: number): Promise<void> {
  const keys = await inSqlTransaction(async (tx) => {
    await lockPerson(tx, userId);
    const set = await loadOpenSet(userId, tx);
    return set ? closeSet(tx, set.id, 'dropped') : [];
  });
  await dropSound(keys);
}

const changedElsewhere = () =>
  errors.conflict('Your profile was changed somewhere else. Reload to see it as it is now.');

/**
 * Add what the person confirmed to their profile, then delete what they said. Lines come back
 * as the person's own words: the profile keeps no quote, because the words behind it go.
 */
export async function confirmSpoken(userId: number, input: unknown): Promise<void> {
  const parsed = confirmedSchema.safeParse(input);
  if (!parsed.success) throw errors.validation('Check what you entered. Something is too long.');
  const confirmed = parsed.data;
  const set = await loadOpenSet(userId);
  if (set?.status !== 'ready') {
    throw errors.conflict('These lines are no longer here. Look at your profile to see it.');
  }
  const profile = await getConfirmedProfile(userId);
  if ((profile?.updatedAt.toISOString() ?? null) !== confirmed.seenAt) throw changedElsewhere();
  let merged;
  try {
    merged = addConfirmed(profile ? profileToForm(profile).input : null, confirmed);
  } catch (error) {
    if (error instanceof RangeError) throw changedElsewhere();
    throw error;
  }
  await saveProfile(userId, merged, profile ? { onlyOver: profile.updatedAt } : {});
  await dropSound(await inSqlTransaction((tx) => closeSet(tx, set.id, 'done')));
}
