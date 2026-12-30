import { recordAudit } from '@/lib/audit';
import type { DbOrTx } from '@/lib/db';
import { errors } from '@/lib/errors';
import { indiaDate } from '@/lib/india-time';
import { findPitchForRole, insertPitch, lockOwnPitch, updatePitch, type PitchRow } from './queries';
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
  if (pitch.status === 'applied') {
    // Nothing else was ever on it: the job goes back to being a saved one.
    await updatePitch(tx, pitchId, { deletedAt: new Date() });
  } else {
    await updatePitch(tx, pitchId, { selfSentOn: null, selfSentVia: null, selfSentStage: null });
  }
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

/**
 * The candidate applied for this job on another site. With no pitch for it, the application is
 * kept on its own, so that the tracker, interviews, offers and the funnel have it. With one, the
 * day stands on it and nothing about the pitch changes: it can still be read and sent.
 */
export async function recordApplied(
  tx: DbOrTx,
  userId: number,
  role: { id: number; companyId: number },
  applied: { on: string; site: string | null },
): Promise<{ pitchId: number; isFirst: boolean }> {
  const found = await findPitchForRole(userId, role.id, tx);
  const facts = { appliedOn: applied.on, appliedSite: applied.site };
  if (!found) {
    const pitch = await insertPitch(tx, {
      userId,
      roleId: role.id,
      companyId: role.companyId,
      status: 'applied',
      selfSentOn: applied.on,
      selfSentVia: 'job_site',
      selfSentStage: 'sent',
      ...facts,
    });
    await recordAudit(
      { actorUserId: userId, action: 'pitch.applied', subjectType: 'pitch', subjectId: pitch.id },
      tx,
    );
    return { pitchId: pitch.id, isFirst: true };
  }
  await updatePitch(tx, found.id, {
    ...facts,
    ...(found.status === 'applied' ? { selfSentOn: applied.on } : {}),
  });
  return { pitchId: found.id, isFirst: found.appliedOn === null };
}

/** They did not apply after all. Their pitch for the job, if there is one, stays as it is. */
export async function clearApplied(
  tx: DbOrTx,
  userId: number,
  pitchId: number,
): Promise<{ isGone: boolean }> {
  const pitch = await lockOwnPitch(tx, userId, pitchId);
  if (!pitch?.appliedOn) throw errors.notFound('That application was not found.');
  if (pitch.status === 'applied') {
    await clearSelfSent(tx, userId, pitchId);
    return { isGone: true };
  }
  await updatePitch(tx, pitchId, { appliedOn: null, appliedSite: null });
  return { isGone: false };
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

/**
 * Throw away a pitch that never went. The row is kept, out of every list. The new application
 * that takes its place when they had applied on another site, or null.
 */
export async function retirePitch(
  tx: DbOrTx,
  userId: number,
  pitchId: number,
  now: Date,
): Promise<{ appliedPitchId: number | null }> {
  let appliedPitchId: number | null = null;
  const pitch = await lockUnsent(tx, userId, pitchId);
  if (pitch.selfSentOn) throw errors.conflict('You sent this pitch, so it is kept as a record.');
  if (pitch.appliedOn) {
    // They applied on another site: the draft goes, that they applied does not.
    await updatePitch(tx, pitchId, { deletedAt: now });
    const kept = await insertPitch(tx, {
      userId,
      roleId: pitch.roleId,
      companyId: pitch.companyId,
      status: 'applied',
      selfSentOn: pitch.appliedOn,
      selfSentVia: 'job_site',
      selfSentStage: 'sent',
      appliedOn: pitch.appliedOn,
      appliedSite: pitch.appliedSite,
    });
    appliedPitchId = kept.id;
  } else {
    await updatePitch(tx, pitchId, { deletedAt: now });
  }
  await recordAudit(
    { actorUserId: userId, action: 'pitch.discarded', subjectType: 'pitch', subjectId: pitchId },
    tx,
  );
  return { appliedPitchId };
}
