import Link from 'next/link';
import { Badge, ButtonLink, Icon, PageHeader, Popover, Stack } from '@/components/ui';
import { requireStaff } from '@/lib/auth/staff-request';
import { listDailySpend, summariseSpend } from '@/modules/ai-spend';
import { getTourCounts, type TourCount } from '@/modules/guide';
import { listStaffActions } from '@/modules/staff';
import { getConfig } from '@/lib/config';
import { ActionLog } from '../ActionLog';
import { DayBars } from '../DayBars';
import { formatAge, formatClock } from '../format';
import { NoneWaiting, Part } from '../parts';
import { loadQueueSummaries, type QueueSummary } from '../queues';
import styles from '../staff.module.css';

const OVERDUE_SHOWN = 4;
const dollars = (amount: number) => `$${amount.toFixed(2)}`;

export default async function StaffHomePage() {
  await requireStaff();
  const now = new Date();
  const [queues, recent, spend, days, tours] = await Promise.all([
    loadQueueSummaries(now),
    listStaffActions({ limit: 8 }),
    summariseSpend(now),
    listDailySpend(now),
    getTourCounts(),
  ]);
  const limit = getConfig().aiDollarsPerDay;
  // The ones past their time first, then the longest.
  const busy = queues
    .filter((queue) => queue.waiting > 0)
    .sort((a, b) => b.late - a.late || b.waiting - a.waiting);
  const overdue = queues
    .flatMap(({ label, overdue: items }) => items.map((item) => ({ ...item, queue: label })))
    .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
  const clear = queues.filter((queue) => queue.waiting === 0);
  return (
    <Stack>
      <PageHeader title="Staff desk" />
      {overdue.length > 0 ? (
        <section className={styles.overdue} aria-label="Past its time" data-testid="overdue">
          <h2>Past its time</h2>
          <ul>
            {overdue.slice(0, OVERDUE_SHOWN).map((item) => (
              <li key={`${item.href}-${item.label}`}>
                <Link href={item.href} prefetch={false}>
                  {item.label}: {item.queue.toLowerCase().replace(/s$/, '')} {item.id}
                </Link>
                <span>{formatClock(item.dueAt, now).text}</span>
                <Icon name="next" size="sm" />
              </li>
            ))}
          </ul>
          {overdue.length > OVERDUE_SHOWN ? (
            <p>{overdue.length - OVERDUE_SHOWN} more in the queues below.</p>
          ) : null}
        </section>
      ) : null}
      {busy.length > 0 ? (
        <ul className={styles.tiles}>
          {busy.map((queue) => (
            <QueueTile key={queue.key} queue={queue} now={now} />
          ))}
        </ul>
      ) : null}
      {clear.length > 0 ? (
        <div className={styles.clear} data-all={busy.length === 0 || undefined}>
          <span>
            <Icon name="check" size="sm" />
            {busy.length === 0 ? 'All clear. Nothing is waiting for a person.' : 'All clear'}
          </span>
          <ul>
            {clear.map((queue) => (
              <li key={queue.key} data-testid={`queue-${queue.key}`}>
                <Link href={queue.href} prefetch={false}>
                  {queue.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className={styles.deskRow}>
        <Part
          title="Latest actions"
          actions={
            <ButtonLink href="/staff/log" size="sm" variant="ghost" prefetch={false}>
              Full log
            </ButtonLink>
          }
        >
          {recent.length > 0 ? (
            <ActionLog rows={recent} />
          ) : (
            <NoneWaiting>Nobody has done anything here yet.</NoneWaiting>
          )}
        </Part>
        <Part
          title="What Claude costs"
          data-testid="ai-spend"
          help="Every paid call by everybody counts against one limit a day. Interview preparation may use 60% of a day."
        >
          <div className={styles.spend}>
            <p>
              <strong>{dollars(spend.today)}</strong>
              <span>
                today, of {dollars(limit)}
                <br />
                {dollars(spend.month)} this month
              </span>
            </p>
            <DayBars days={days} limit={limit} />
            {spend.tasks.length > 0 ? (
              <Popover label="By task, this month" icon="text">
                <ul className={styles.costs} aria-label="This month by task">
                  {spend.tasks.slice(0, 10).map((row) => (
                    <li key={row.task}>
                      <span>{row.task}</span>
                      <span>
                        {row.calls} {row.calls === 1 ? 'call' : 'calls'} · {dollars(row.dollars)}
                      </span>
                    </li>
                  ))}
                </ul>
              </Popover>
            ) : null}
          </div>
        </Part>
      </div>
      <Part
        title="The guided tour"
        data-testid="tour-counts"
        help="People counted once each, however often they take it. Somebody who closed it and finished it later counts as finished."
      >
        <div className={styles.tours}>
          {tours.map((tour) => (
            <TourSide key={tour.side} tour={tour} />
          ))}
        </div>
      </Part>
    </Stack>
  );
}

function TourSide({ tour }: { tour: TourCount }) {
  return (
    <section aria-label={tour.side === 'candidate' ? 'Candidates' : 'Hiring teams'}>
      <h3>{tour.side === 'candidate' ? 'Candidates' : 'Hiring teams'}</h3>
      <p>
        <b>{tour.started.toLocaleString('en-IN')}</b> started{' '}
        <b>{tour.finished.toLocaleString('en-IN')}</b> finished
      </p>
      {tour.closedAt.length > 0 ? (
        <>
          <h4>Closed at</h4>
          <ul>
            {tour.closedAt.map(({ title, people }) => (
              <li key={title}>
                <span>{title}</span>
                <span>{people.toLocaleString('en-IN')}</span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p>Nobody has closed it early.</p>
      )}
    </section>
  );
}

/** One queue with something in it: how much, how old, and what the clock says. */
function QueueTile({ queue, now }: { queue: QueueSummary; now: Date }) {
  const { key, label, href, waiting, late, nextDue, oldest } = queue;
  return (
    <li data-testid={`queue-${key}`} data-late={late > 0 || undefined}>
      <Link href={href} prefetch={false}>
        {label}
      </Link>
      <strong>{waiting.toLocaleString('en-IN')}</strong>
      <p>
        {late > 0 ? <Badge tone="red">{late} overdue</Badge> : null}
        {late === 0 && nextDue ? (
          <Badge tone="amber">{formatClock(nextDue, now).text}</Badge>
        ) : null}
        <span>{oldest ? `Oldest ${formatAge(oldest, now)}` : 'Waiting for a decision'}</span>
      </p>
      <Icon name="next" size="sm" />
    </li>
  );
}
