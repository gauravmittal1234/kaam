import { recordAudit } from '@/lib/audit';
import type { DbOrTx } from '@/lib/db';
import { errors } from '@/lib/errors';
import { indiaDate } from '@/lib/india-time';
import { lockOwnPitch, updatePitch, type PitchRow } from './queries';
import type { SelfSent, SelfSentStage } from './types';

/**
 * A pitch the candidate sent themself, away from Rolish, and a pitch they threw away. Both
 * run in the caller's transaction: outreach adds the timeline and checks what else hangs
 * on the pitch.
 */

const NOT_FOUND = 'That pitch was not found.';

/** What the candidate said about sending it themself. Null: they said nothing. */
export function selfSentOf(
  row: Pick<PitchRow, 'selfSentOn' | 'selfSentVia' | 'selfSentStage'>,
): SelfSent | null {
  return row.selfSentOn && row.selfSentVia && row.selfSentStage
    ? { on: row.selfSentOn, via: row.selfSentVia, stage: row.selfSentStage }
    : null;
}

async function lockUnsent(tx: DbOrTx, userId: number, pitchId: number): Promise<PitchRow> {
  const pitch = await lockOwnPitch(tx, userId, pitchId);
  if (!pitch) throw errors.notFound(NOT_FOUND);
  if (pitch.sentAt) throw errors.conflict('Rolish has already sent this pitch.');
  if (pitch.sendLockedAt) throw errors.conflict('This pitch is being sent right now.');
  return pitch;
}

/** Record that they sent it. Nobody has to be on the pitch, and nothing in it has to be checked. */
export async function recordSelfSent(
  tx: DbOrTx,
  userId: number,
  pitchId: number,
  value: Pick<SelfSent, 'on' | 'via'>,
): Promise<void> {
  const pitch = await lockUnsent(tx, userId, pitchId);
  if (pitch.selfSentOn) throw errors.conflict('You already said that you sent this one.');
  if (pitch.status !== 'needs_review' && pitch.status !== 'approved') {
    throw errors.conflict('This pitch is not written yet.');
  }
  if (value.on < indiaDate(pitch.createdAt)) {
    throw errors.validation('That is before this pitch was started. Check the date.');
  }
  await updatePitch(tx, pitchId, {
    selfSentOn: value.on,
    selfSentVia: value.via,
    selfSentStage: 'sent',
  });
  await recordAudit(
    {
      actorUserId: userId,
      action: 'pitch.self_sent',
      subjectType: 'pitch',
      subjectId: pitchId,
      detail: { via: value.via, on: value.on },
    },
    tx,
  );
}

/** Take that back. The pitch is what it was before, approval and all. */
export async function clearSelfSent(tx: DbOrTx, userId: number, pitchId: number): Promise<void> {
  const pitch = await lockOwnPitch(tx, userId, pitchId);
  if (!pitch) throw errors.notFound(NOT_FOUND);
  if (!pitch.selfSentOn) throw errors.conflict('This pitch is not marked as sent by you.');
  if (pitch.selfSentStage !== 'sent') {
    throw errors.conflict(
      'This application has moved on since you sent it. Set its stage back to Sent first.',
    );
  }
  await updatePitch(tx, pitchId, { selfSentOn: null, selfSentVia: null, selfSentStage: null });
  await recordAudit(
    {
      actorUserId: userId,
      action: 'pitch.self_sent_undone',
      subjectType: 'pitch',
      subjectId: pitchId,
    },
    tx,
  );
}

/** Where a pitch they sent themself stands, locked for a change. Null: they did not. */
export async function lockSelfSentStage(
  tx: DbOrTx,
  userId: number,
  pitchId: number,
): Promise<SelfSentStage | null> {
  return (await lockOwnPitch(tx, userId, pitchId))?.selfSentStage ?? null;
}

export async function setSelfSentStage(
  tx: DbOrTx,
  pitchId: number,
  stage: SelfSentStage,
): Promise<void> {
  await updatePitch(tx, pitchId, { selfSentStage: stage });
}

/** Throw away a pitch that never went. The row is kept, out of every list. */
export async function retirePitch(
  tx: DbOrTx,
  userId: number,
  pitchId: number,
  now: Date,
): Promise<void> {
  const pitch = await lockUnsent(tx, userId, pitchId);
  if (pitch.selfSentOn) throw errors.conflict('You sent this pitch, so it is kept as a record.');
  await updatePitch(tx, pitchId, { deletedAt: now });
  await recordAudit(
    { actorUserId: userId, action: 'pitch.discarded', subjectType: 'pitch', subjectId: pitchId },
    tx,
  );
}
