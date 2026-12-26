import type { Sql } from '@/lib/db/tx';
import { REMOVED_CONTENT_KEPT_DAYS } from './constants';
import * as q from './queries';
import { closeReportsInGroup, removeContentOfClosedGroups } from './safety-queries';

/** Give a group with no owner to its longest-standing moderator or member; close it if nobody is left. */
export async function handOver(
  tx: Sql,
  groupId: number,
  now: Date,
): Promise<'promoted' | 'closed'> {
  const successor = await q.loadSuccessor(tx, groupId);
  if (successor === null) {
    await q.closeGroup(tx, groupId, now);
    // Nobody can open it now: its text is kept 180 days and then blanked, like any removal.
    await removeContentOfClosedGroups(tx, groupId, REMOVED_CONTENT_KEPT_DAYS);
    await closeReportsInGroup(tx, groupId, { userId: null, staff: null, now });
    return 'closed';
  }
  await q.setRole(tx, successor, 'owner');
  return 'promoted';
}
