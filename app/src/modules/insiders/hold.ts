import { inSqlTransaction } from '@/lib/db/tx';
import { loadCompanyStanding } from '@/modules/companies';
import { expireHoldsAtCompany, loadUpcomingIdsAtCompany } from './queries';
import { cancelByRolish } from './sessions';

/**
 * A company was put on hold: its insiders are already hidden and cannot be booked. Every
 * booked session that has not begun is cancelled and the candidate gets the whole price back.
 * One that has begun is settled in the usual way. Safe to repeat.
 */
export async function cancelSessionsOfHeldCompany(
  companyId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  if (!(await loadCompanyStanding(companyId))?.isOnHold) return;
  await inSqlTransaction((tx) => expireHoldsAtCompany(tx, companyId));
  await cancelByRolish(await loadUpcomingIdsAtCompany(companyId, now), now);
}
