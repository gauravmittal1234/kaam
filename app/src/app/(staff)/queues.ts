import { groupReportsQueue } from '@/modules/groups';
import { companiesQueue, heldCompaniesQueue } from '@/modules/hiring';
import { insiderReportsQueue, waitingSessionsQueue } from '@/modules/insiders';
import type { StaffQueue, StaffQueueItem } from '@/modules/staff';
import { waitlistQueue } from '@/modules/waitlist';

/** The queues on the desk, each with its page: the same ones the alerts read. */
const QUEUES: { queue: StaffQueue; href: string }[] = [
  { queue: groupReportsQueue, href: '/staff/groups' },
  { queue: companiesQueue, href: '/staff/companies' },
  { queue: heldCompaniesQueue, href: '/staff/companies' },
  { queue: insiderReportsQueue, href: '/staff/insiders' },
  { queue: waitingSessionsQueue, href: '/staff/insiders' },
  { queue: waitlistQueue, href: '/staff/waitlist' },
];

export interface QueueSummary {
  key: string;
  label: string;
  href: string;
  waiting: number;
  late: number;
  /** The first time limit still ahead. */
  nextDue: Date | null;
  /** When the one waiting longest came in. Null: its queue does not say. */
  oldest: Date | null;
}

const isLate = (item: StaffQueueItem, now: Date) => item.clocks.some(({ dueAt }) => dueAt < now);

export async function loadQueueSummaries(now: Date): Promise<QueueSummary[]> {
  return Promise.all(
    QUEUES.map(async ({ queue, href }) => {
      const items = await queue.load(now);
      const ahead = items
        .flatMap(({ clocks }) => clocks.map(({ dueAt }) => dueAt.getTime()))
        .filter((due) => due >= now.getTime());
      const since = items.flatMap((item) => [
        ...(item.since ? [item.since.getTime()] : []),
        ...item.clocks.map(({ startedAt }) => startedAt.getTime()),
      ]);
      return {
        key: queue.key,
        label: queue.label,
        href,
        waiting: items.length,
        late: items.filter((item) => isLate(item, now)).length,
        nextDue: ahead.length > 0 ? new Date(Math.min(...ahead)) : null,
        oldest: since.length > 0 ? new Date(Math.min(...since)) : null,
      };
    }),
  );
}
