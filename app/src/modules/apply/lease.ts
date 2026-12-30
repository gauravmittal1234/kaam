import { inSqlTransaction, lockKey, type Sql } from '@/lib/db/tx';
import { endLease, endOldLeases, loadTaskForRole } from './task-queries';

/** What every reader and every change of the queue does first, one at a time for each person. */

/** After this many starts that came to nothing, the person is asked to look. */
const MOST_TRIES = 3;

export function withQueue<T>(userId: number, now: Date, work: (tx: Sql) => Promise<T>): Promise<T> {
  return inSqlTransaction(async (tx) => {
    await lockKey(tx, `apply-queue:${userId}`);
    await endOldLeases(tx, userId, now, MOST_TRIES);
    return work(tx);
  });
}
export const sweep = (userId: number, now: Date) => withQueue(userId, now, async () => undefined);

/** Told from elsewhere how it ended: by the person, or by the site's own email. */
export async function settleTask(
  userId: number,
  roleId: number,
  state: 'applied' | 'stopped',
  proof: string | null,
  now: Date,
): Promise<void> {
  await withQueue(userId, now, async (tx) => {
    const task = await loadTaskForRole(tx, userId, roleId);
    if (task && task.state !== state) await endLease(tx, userId, task.id, { state, proof }, now);
  });
}
