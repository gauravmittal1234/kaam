import { createHash } from 'node:crypto';
import { recordAudit } from '@/lib/audit';
import { inSqlTransaction, lockKey, type Sql } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { enqueueUnique } from '@/lib/jobs/queue';
import { getPorts } from '@/ports/registry';
import { assertCandidate, isNotetakerOn, NOTETAKER_OFF } from './access';
import {
  LIMITS,
  NOTICE_TEXT,
  NOTICE_VERSION,
  type ConsentRecord,
  type CreateSessionRequest,
  type CreateSessionResponse,
  type FinishReason,
  type FinishRequest,
  type FinishResponse,
  type Track,
} from './contract';
import { findEmployerPolicy } from './employer-policies';
import { NotetakerError, refuse } from './failure';
import { ownInterview } from './interviews';
import { NOTETAKER_TRANSCRIBE_JOB } from './job-kinds';
import {
  PAGE_NOTICE_TEXT,
  PAGE_NOTICE_VERSION,
  tracksOf,
  type Setting,
  type Source,
} from './page-contract';
import { AUDIO_PERIOD_MS, AUDIO_SECONDS_LIMIT, DAY_MS, SESSIONS_PER_DAY } from './limits';
import {
  addUsage,
  closeSession,
  emptySession,
  findByClientId,
  insertMissingChunks,
  insertSession,
  listChunks,
  listSessionIdsOf,
  lockSession,
  removeSessionRow,
  revokeAllTokens,
  storageKeysOf,
  sumUsage,
} from './queries';

/** Recordings: made with a consent record, closed once, deleted for good. */

/**
 * Every notice Rolish has ever asked a candidate to read out, by version. When the text in
 * the contract changes, add the new one and keep the old: installed extensions lag behind.
 */
const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');
const KNOWN_NOTICES: Readonly<Record<number, string>> = {
  [NOTICE_VERSION]: sha256(NOTICE_TEXT),
  [PAGE_NOTICE_VERSION]: sha256(PAGE_NOTICE_TEXT),
};

const isKnownNotice = (consent: ConsentRecord) =>
  KNOWN_NOTICES[consent.noticeVersion] === consent.noticeTextSha256;

export const consentRequired = () =>
  new NotetakerError('consent_required', 'The consent step is missing or out of date.');

export const publicId = (id: number) => `ses_${id}`;
export function sessionIdFrom(raw: string): number {
  const id = Number(/^ses_([1-9]\d{0,9})$/.exec(raw)?.[1] ?? 0);
  if (id < 1 || id > 2_147_483_647) throw refuse.notFound();
  return id;
}

export async function createRecording(
  userId: number,
  request: CreateSessionRequest,
  options: { now?: Date; source?: Source; setting?: Setting } = {},
): Promise<CreateSessionResponse> {
  const now = options.now ?? new Date();
  await assertCandidate(userId);
  if (!isKnownNotice(request.consent)) throw consentRequired();
  if (request.extensionVersion.length > 40) throw refuse.invalid();
  if (!isNotetakerOn()) throw new NotetakerError('server_error', NOTETAKER_OFF);

  const interview = request.interviewId ? await ownInterview(userId, request.interviewId) : null;
  // What the extension was told is kept, but the server looks for itself.
  const policy = !interview
    ? 'not_checked'
    : (findEmployerPolicy(interview.companyName)?.policy ?? 'no_known_rule');
  // Telling what they remember afterwards records nobody else: no employer rule is about that.
  const isBarred = policy === 'forbids' && options.setting !== 'memo';
  if (isBarred && request.employerCheck.overrideConfirmedAt === null) {
    throw new NotetakerError(
      'employer_forbids',
      'This employer does not allow candidates to use notetakers.',
    );
  }

  const { id, isNew } = await inSqlTransaction(async (tx) => {
    await lockKey(tx, `notetaker:${userId}`);
    const existing = await findByClientId(tx, userId, request.clientSessionId);
    if (existing) {
      if (existing.status === 'deleting') throw refuse.notFound();
      return { id: existing.id, isNew: false };
    }
    if ((await sumUsage(tx, userId, 'session', ago(now, DAY_MS))) >= SESSIONS_PER_DAY) {
      throw new NotetakerError(
        'rate_limited',
        `You can take notes on ${SESSIONS_PER_DAY} calls in 24 hours. Try again later.`,
      );
    }
    if ((await sumUsage(tx, userId, 'audio', ago(now, AUDIO_PERIOD_MS))) >= AUDIO_SECONDS_LIMIT) {
      throw new NotetakerError(
        'rate_limited',
        'You have used all the interview notes for this 30-day period.',
      );
    }
    await addUsage(tx, userId, 'session', 1, now);
    const created = await insertSession(tx, {
      userId,
      pitchId: interview?.pitchId ?? null,
      bookedInterviewId: interview?.bookedInterviewId ?? null,
      request,
      source: options.source ?? 'extension',
      setting: options.setting ?? 'call',
      employerPolicy: policy,
      now,
    });
    return { id: created, isNew: true };
  });
  if (isNew) {
    await recordAudit({
      actorUserId: userId,
      action: 'notetaker.recording_started',
      subjectType: 'notetaker_session',
      subjectId: id,
      detail: { mode: request.mode, overrode: isBarred },
    });
  }
  return {
    sessionId: publicId(id),
    maxChunkBytes: LIMITS.maxChunkBytes,
    maxChunksPerTrack: LIMITS.maxChunksPerTrack,
  };
}

const ago = (now: Date, ms: number) => new Date(now.getTime() - ms);
const byPlace = (a: { track: Track; seq: number }, b: { track: Track; seq: number }) =>
  a.track === b.track ? a.seq - b.seq : a.track === 'tab' ? -1 : 1;

/**
 * Close a locked recording: every number that should be there and is not becomes a
 * "missing" row, which is how the transcript later shows a gap.
 */
async function close(
  tx: Sql,
  sessionId: number,
  counts: { track: Track; chunkCount: number }[],
  ending: { endedAt: Date; reason: FinishReason; now: Date },
): Promise<void> {
  const chunks = await listChunks(tx, sessionId);
  const absent: { track: Track; seq: number }[] = [];
  for (const { track, chunkCount } of counts) {
    const held = new Set(chunks.filter((chunk) => chunk.track === track).map((chunk) => chunk.seq));
    const total = Math.max(chunkCount, ...[...held].map((seq) => seq + 1));
    for (let seq = 0; seq < total; seq += 1) if (!held.has(seq)) absent.push({ track, seq });
  }
  await insertMissingChunks(tx, sessionId, absent);
  await closeSession(tx, sessionId, ending);
}

export async function finishRecording(
  userId: number,
  sessionId: number,
  request: FinishRequest,
  options: { now?: Date } = {},
): Promise<FinishResponse> {
  const now = options.now ?? new Date();
  await assertCandidate(userId);
  const { missing, isFirst } = await inSqlTransaction(async (tx) => {
    const session = await lockSession(tx, sessionId, userId);
    if (!session || session.status === 'deleting') throw refuse.notFound();
    const tracks = request.tracks.map((item) => item.track);
    if (
      new Set(tracks).size !== tracks.length ||
      tracks.some((track) => !tracksOf(session).includes(track))
    ) {
      throw refuse.invalid();
    }
    const first = session.status === 'recording';
    if (first) {
      await close(tx, sessionId, request.tracks, {
        endedAt: new Date(request.endedAt),
        reason: request.reason,
        now,
      });
    }
    const gone = (await listChunks(tx, sessionId)).filter((chunk) => chunk.status === 'missing');
    return {
      missing: gone.map(({ track, seq }) => ({ track, seq })).sort(byPlace),
      isFirst: first,
    };
  });
  if (isFirst) await enqueueUnique(NOTETAKER_TRANSCRIBE_JOB, { sessionId });
  return { status: missing.length > 0 ? 'incomplete' : 'processing', missing };
}

/** The computer was lost, or the extension removed: close it with what there is. */
export async function closeAbandoned(sessionId: number, now: Date): Promise<void> {
  const closed = await inSqlTransaction(async (tx) => {
    const session = await lockSession(tx, sessionId);
    if (session?.status !== 'recording') return false;
    const chunks = await listChunks(tx, sessionId);
    const lastMs = Math.max(
      0,
      ...chunks.map((chunk) => (chunk.startMs ?? 0) + (chunk.durationMs ?? 0)),
    );
    await close(
      tx,
      sessionId,
      tracksOf(session).map((track) => ({ track, chunkCount: 0 })),
      { endedAt: new Date(session.startedAt.getTime() + lastMs), reason: 'interrupted', now },
    );
    return true;
  });
  if (closed) await enqueueUnique(NOTETAKER_TRANSCRIBE_JOB, { sessionId });
}

/**
 * Remove a recording and everything made from it. First, in one step, it is hidden and its
 * words are erased; then the files go; then the last row. If the files cannot be removed
 * now, the row stays as "deleting" and the upkeep run finishes the work.
 */
export async function eraseSession(sessionId: number): Promise<void> {
  await inSqlTransaction(async (tx) => {
    await lockSession(tx, sessionId);
    await emptySession(tx, sessionId);
  });
  for (const key of await storageKeysOf(sessionId)) await getPorts().storage.remove(key);
  await removeSessionRow(sessionId);
}

/** False when there is nothing of the caller's by that id. */
async function deleteOwn(userId: number, sessionId: number): Promise<boolean> {
  await assertCandidate(userId);
  const session = await inSqlTransaction((tx) => lockSession(tx, sessionId, userId));
  if (!session) return false;
  await eraseSession(sessionId);
  await recordAudit({
    actorUserId: userId,
    action: 'notetaker.recording_deleted',
    subjectType: 'notetaker_session',
    subjectId: sessionId,
  });
  return true;
}

/** For the extension: refusals in the contract's words. */
export async function deleteRecording(userId: number, sessionId: number): Promise<void> {
  if (!(await deleteOwn(userId, sessionId))) throw refuse.notFound();
}

/** For the candidate's own screen. */
export async function deleteNotes(userId: number, sessionId: number): Promise<void> {
  if (!(await deleteOwn(userId, sessionId))) throw errors.notFound('Those notes were not found.');
}

/**
 * Everything the notetaker holds about one person, and every browser of theirs. For
 * account deletion: it asks for no session, so the caller must be sure who is asking.
 */
export async function deleteAllForUser(userId: number): Promise<void> {
  await revokeAllTokens(userId);
  for (const id of await listSessionIdsOf(userId)) await eraseSession(id);
}
