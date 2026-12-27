import { getConfig } from '@/lib/config';
import { listStaff } from '@/lib/auth/staff';
import { inSqlTransaction, lockKey } from '@/lib/db/tx';
import { getLogger } from '@/lib/logger';
import { getPorts } from '@/ports/registry';
import { insertAlerts, loadLastAlertAt, loadSaid } from './queries';
import {
  registeredStaffQueues,
  type StaffClock,
  type StaffQueue,
  type StaffQueueItem,
} from './queue';

/**
 * Emails to staff that something is waiting. An email holds counts and a link, nothing else:
 * no names, no addresses, nothing anybody wrote or reported.
 *
 * Each item is said once when it is new, once shortly before a time limit, and once when the
 * limit has passed. Everything unsaid goes in one email.
 */

const MINUTE = 60_000;
/** The least time between two emails, whatever happens. */
const FLOOR_MS = 5 * MINUTE;
/** An item with a limit this close is not held back to arrive together with others. */
const URGENT_MS = 3 * 60 * MINUTE;

/** Remind with a quarter of the time left: at least 30 minutes ahead, at most a day. */
function remindAt(clock: StaffClock): number {
  const window = clock.dueAt.getTime() - clock.startedAt.getTime();
  const lead = Math.min(Math.max(window / 4, 30 * MINUTE), 24 * 60 * MINUTE);
  return clock.dueAt.getTime() - lead;
}

interface Pending {
  queue: StaffQueue;
  fresh: number;
  soon: number;
  late: number;
  isUrgent: boolean;
  /** The email may go once this much time has passed since the last one. */
  waitMs: number;
  stages: { itemId: number; stage: string }[];
}

function look(queue: StaffQueue, items: StaffQueueItem[], now: Date, known: Set<string>): Pending {
  const pending: Pending = {
    queue,
    fresh: 0,
    soon: 0,
    late: 0,
    isUrgent: false,
    waitMs: Number.POSITIVE_INFINITY,
    stages: [],
  };
  const add = (itemId: number, stage: string): boolean => {
    if (known.has(`${itemId}:${stage}`)) return false;
    pending.stages.push({ itemId, stage });
    return true;
  };
  for (const { id, clocks } of items) {
    if (add(id, 'new')) {
      pending.fresh += 1;
      const isUrgent = clocks.some((clock) => clock.dueAt.getTime() - now.getTime() <= URGENT_MS);
      pending.isUrgent ||= isUrgent;
      const wait = isUrgent ? FLOOR_MS : queue.quietMinutes * MINUTE;
      pending.waitMs = Math.min(pending.waitMs, wait);
    }
    let isSoon = false;
    let isLate = false;
    for (const clock of clocks) {
      if (now.getTime() < remindAt(clock)) continue;
      const hasPassed = now >= clock.dueAt;
      if (add(id, `${clock.name}_soon`) && !hasPassed) isSoon = true;
      if (hasPassed && add(id, `${clock.name}_late`)) isLate = true;
    }
    if (isLate) pending.late += 1;
    else if (isSoon) pending.soon += 1;
    if (isLate || isSoon) {
      pending.isUrgent = true;
      pending.waitMs = FLOOR_MS;
    }
  }
  return pending;
}

function describe({ queue, fresh, soon, late }: Pending): string {
  const its = (n: number) => (n === 1 ? 'its time limit' : 'their time limits');
  const parts = [
    late ? `${late} past ${its(late)}` : '',
    soon ? `${soon} close to ${its(soon)}` : '',
    fresh ? `${fresh} new` : '',
  ].filter(Boolean);
  return `${queue.label}: ${parts.join(', ')}`;
}

/** Run by the worker every minute. Safe to run twice at once. */
export async function runStaffAlerts(
  options: { now?: Date; queues?: StaffQueue[] } = {},
): Promise<{ sent: number }> {
  const now = options.now ?? new Date();
  const queues = options.queues ?? registeredStaffQueues();
  const { appName, appUrl } = getConfig();
  // Read over other connections first: a transaction that waits for a second connection can
  // end up waiting for work that waits for it.
  const loaded: { queue: StaffQueue; items: StaffQueueItem[] }[] = [];
  for (const queue of queues) {
    try {
      loaded.push({ queue, items: await queue.load(now) });
    } catch (error) {
      getLogger().error('staff.queue_not_read', { queue: queue.key, err: error });
    }
  }
  const staff = await listStaff();
  return inSqlTransaction(async (tx) => {
    await lockKey(tx, 'staff:alerts');
    const waiting: Pending[] = [];
    for (const { queue, items } of loaded) {
      const known = await loadSaid(
        tx,
        queue.key,
        items.map((item) => item.id),
      );
      const found = look(queue, items, now, known);
      if (found.stages.length > 0) waiting.push(found);
    }
    if (waiting.length === 0) return { sent: 0 };
    const last = await loadLastAlertAt(tx);
    const sinceLast = last ? now.getTime() - last.getTime() : Number.POSITIVE_INFINITY;
    if (!waiting.some((pending) => sinceLast >= pending.waitMs)) return { sent: 0 };

    if (staff.length === 0) {
      getLogger().warn('staff.nobody_to_alert', { queues: waiting.length });
      return { sent: 0 };
    }
    const isUrgent = waiting.some((pending) => pending.isUrgent);
    const subject = `${appName} staff desk: ${isUrgent ? 'urgent, ' : ''}something is waiting`;
    const body = [
      waiting.map(describe).join('\n'),
      `${appUrl}/staff`,
      `If the page is not found, sign in first with this address: ${appUrl}/sign-in`,
    ].join('\n\n');
    let sent = 0;
    for (const person of staff) {
      try {
        await getPorts().notify.send({ channel: 'email', to: person.email, subject, body });
        sent += 1;
      } catch (error) {
        getLogger().error('staff.alert_not_sent', { staffMemberId: person.id, err: error });
      }
    }
    // Nobody was told: leave everything unsaid, and the next run tries again.
    if (sent > 0) {
      const said = waiting.flatMap(({ queue, stages }) =>
        stages.map((stage) => ({ queue: queue.key, ...stage })),
      );
      await insertAlerts(tx, said, now);
    }
    return { sent };
  });
}
