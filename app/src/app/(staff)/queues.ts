import { groupReportsQueue } from '@/modules/groups';
import { companiesQueue, heldCompaniesQueue } from '@/modules/hiring';
import { insiderReportsQueue, waitingSessionsQueue } from '@/modules/insiders';
import { arePlansOn, passRefundsQueue } from '@/modules/plans';
import { paymentProblemsQueue } from '@/modules/payment-problems';
import { invitationReportsQueue } from '@/modules/people';
import type { StaffQueue, StaffQueueItem } from '@/modules/staff';
import { waitlistQueue } from '@/modules/waitlist';

/** The queues on the desk, each with its page: the same ones the alerts read. */
const QUEUES: { queue: StaffQueue; href: string; one?: (id: number) => string }[] = [
  { queue: groupReportsQueue, href: '/staff/groups', one: (id) => `/staff/groups/${id}` },
  { queue: companiesQueue, href: '/staff/companies' },
  { queue: heldCompaniesQueue, href: '/staff/companies' },
  { queue: insiderReportsQueue, href: '/staff/insiders' },
  { queue: waitingSessionsQueue, href: '/staff/insiders' },
  { queue: passRefundsQueue, href: '/staff/plans' },
  { queue: paymentProblemsQueue, href: '/staff/plans' },
  { queue: invitationReportsQueue, href: '/staff/invitations' },
  { queue: waitlistQueue, href: '/staff/waitlist' },
];

export interface QueueSummary {
  key: string;
  label: string;
  href: string;
  waiting: number;
  late: number;
  /** The ones past their time, the longest first, each with the page that settles it. */
  overdue: { id: number; label: string; href: string; dueAt: Date }[];
  /** The first time limit still ahead. */
  nextDue: Date | null;
  /** When the one waiting longest came in. Null: its queue does not say. */
  oldest: Date | null;
}

const CLOCK_LABEL: Record<string, string> = { acknowledge: 'Acknowledge', decision: 'Decide' };

const isLate = (item: StaffQueueItem, now: Date) => item.clocks.some(({ dueAt }) => dueAt < now);

export async function loadQueueSummaries(now: Date): Promise<QueueSummary[]> {
  const all = await Promise.all(
    QUEUES.map(async ({ queue, href, one }) => {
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
        overdue: items
          .flatMap((item) =>
            item.clocks
              .filter(({ dueAt }) => dueAt < now)
              .map(({ name, dueAt }) => ({
                id: item.id,
                label: CLOCK_LABEL[name] ?? 'Decide',
                href: one ? one(item.id) : href,
                dueAt,
              })),
          )
          .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime()),
        nextDue: ahead.length > 0 ? new Date(Math.min(...ahead)) : null,
        oldest: since.length > 0 ? new Date(Math.min(...since)) : null,
      };
    }),
  );
  // Nothing about passes is on the desk before there are any.
  return all.filter(
    ({ key, waiting }) => key !== passRefundsQueue.key || waiting > 0 || arePlansOn(now),
  );
}
