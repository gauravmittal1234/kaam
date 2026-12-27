import Link from 'next/link';
import { Badge, ButtonLink, Card, CardBody, CardHeader } from '@/components/ui';
import { requireStaff } from '@/lib/auth/staff-request';
import { summariseSpend } from '@/modules/ai-spend';
import { listStaffActions } from '@/modules/staff';
import { getConfig } from '@/lib/config';
import { ActionLog } from '../ActionLog';
import { formatClock } from '../format';
import { loadQueueSummaries } from '../queues';
import styles from '../staff.module.css';

const dollars = (amount: number) => `$${amount.toFixed(2)}`;

export default async function StaffHomePage() {
  await requireStaff();
  const now = new Date();
  const [queues, recent, spend] = await Promise.all([
    loadQueueSummaries(now),
    listStaffActions({ limit: 10 }),
    summariseSpend(now),
  ]);
  return (
    <>
      <Card>
        <CardHeader level={1} title="Staff desk" subtitle="What is waiting for a person." />
        <ul className={styles.rows}>
          {queues.map((queue) => (
            <li key={queue.key} className={styles.row} data-testid={`queue-${queue.key}`}>
              <div className={styles.title}>
                <Link href={queue.href} prefetch={false}>
                  {queue.label}
                </Link>
              </div>
              <div className={styles.side}>
                {queue.late > 0 ? <Badge tone="red">{queue.late} overdue</Badge> : null}
                {queue.nextDue ? (
                  <Badge tone="amber">Next limit: {formatClock(queue.nextDue, now).text}</Badge>
                ) : null}
                <Badge tone={queue.waiting > 0 ? 'indigo' : 'neutral'}>
                  {queue.waiting} waiting
                </Badge>
              </div>
            </li>
          ))}
        </ul>
      </Card>
      <Card data-testid="ai-spend">
        <CardHeader
          title="What Claude costs"
          subtitle={`Today ${dollars(spend.today)} of a ${dollars(getConfig().aiDollarsPerDay)} daily limit, of which interview preparation may use 60%. This month ${dollars(spend.month)}.`}
        />
        {spend.tasks.length > 0 ? (
          <ul className={styles.rows}>
            {spend.tasks.slice(0, 10).map((row) => (
              <li key={row.task} className={styles.row}>
                <div className={styles.title}>{row.task}</div>
                <div className={styles.side}>
                  <Badge tone="neutral">
                    {row.calls} {row.calls === 1 ? 'call' : 'calls'}
                  </Badge>
                  <Badge tone="neutral">{dollars(row.dollars)}</Badge>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <CardBody>Nothing has been spent this month.</CardBody>
        )}
      </Card>
      <Card>
        <CardHeader
          title="Latest actions"
          actions={
            <ButtonLink href="/staff/log" size="sm" variant="quiet" prefetch={false}>
              Full log
            </ButtonLink>
          }
        />
        {recent.length > 0 ? <ActionLog rows={recent} /> : <CardBody>Nothing yet.</CardBody>}
      </Card>
    </>
  );
}
