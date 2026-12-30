import { inSqlTransaction, lockKey, type Sql } from '@/lib/db/tx';
import { endOldRestore } from './profile-queries';
import {
  endLease,
  endOldLeases,
  loadTaskForRole,
  markFirstSent,
  type TaskRecord,
} from './task-queries';

/** What every reader and every change of the queue does first, one at a time for each person. */

/** After this many starts that came to nothing, the person is asked to look. */
const MOST_TRIES = 3;

export function withQueue<T>(userId: number, now: Date, work: (tx: Sql) => Promise<T>): Promise<T> {
  return inSqlTransaction(async (tx) => {
    await lockKey(tx, `apply-queue:${userId}`);
    await endOldLeases(tx, userId, now, MOST_TRIES);
    await endOldRestore(tx, userId, now, MOST_TRIES);
    return work(tx);
  });
}
export const sweep = (userId: number, now: Date) => withQueue(userId, now, async () => undefined);

/** A form that Rolish filled in was sent, by whoever pressed, and the site says that it has it. */
const wasFilledIn = (task: TaskRecord) =>
  task.state === 'submitting' ||
  task.state === 'unconfirmed' ||
  (task.state === 'needs_you' && task.reason === 'send');

/** Told from elsewhere how it ended: by the person, or by the site's own email. */
export async function settleTask(
  userId: number,
  roleId: number,
  state: 'applied' | 'stopped',
  /** Null: only the person says so. That proves nothing about the form. */
  proof: string | null,
  now: Date,
): Promise<void> {
  await withQueue(userId, now, async (tx) => {
    const task = await loadTaskForRole(tx, userId, roleId);
    if (!task || task.state === state) return;
    if (proof && wasFilledIn(task)) {
      await markFirstSent(tx, userId, task.appliedOn ?? task.site, now);
    }
    const confirmedBy = state === 'applied' ? (proof ? 'email' : 'person') : null;
    await endLease(tx, userId, task.id, { state, proof, confirmedBy }, now);
  });
}
