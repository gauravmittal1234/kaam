import { loadCompanyStanding } from '@/modules/companies';
import { notifyCandidate } from './notify';
import {
  cancelPendingFollowUps,
  insertEvent,
  inTransaction,
  listPitchesWithPendingFollowUps,
} from './queries';

/**
 * A company was put on hold: cancel the follow-ups still waiting to go to it, and tell each
 * candidate once. Until this has run, the check at the moment of sending stops them. They do
 * not come back when the hold ends: by then the candidate should decide again. Safe to repeat.
 */
export async function cancelFollowUpsOfHeldCompany(
  companyId: number,
  options: { now?: Date } = {},
): Promise<void> {
  const now = options.now ?? new Date();
  if (!(await loadCompanyStanding(companyId))?.isOnHold) return;
  for (const { pitchId, userId } of await listPitchesWithPendingFollowUps(companyId)) {
    const cancelled = await inTransaction(async (tx) => {
      const count = await cancelPendingFollowUps(tx, pitchId, 'hold');
      if (count > 0) {
        await insertEvent(tx, {
          pitchId,
          userId,
          kind: 'follow_ups_cancelled',
          detail: `${count} cancelled because the company is on hold`,
          occurredAt: now,
        });
      }
      return count;
    });
    if (cancelled === 0) continue;
    await notifyCandidate(userId, {
      subject: 'follow-ups for one of your pitches were cancelled',
      body: 'A company you pitched is on hold while Rolish checks the company’s details. The follow-ups that were waiting to go to it have been cancelled, and nothing more will be sent. You do not need to do anything. Open your tracker to see which pitch it is.',
      path: `/tracker/${pitchId}`,
    });
  }
}
