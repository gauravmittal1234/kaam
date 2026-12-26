import Link from 'next/link';
import { Badge, ButtonLink, Card, CardBody, CardHeader } from '@/components/ui';
import { requireStaff } from '@/lib/auth/staff-request';
import { listStaffActions } from '@/modules/staff';
import { ActionLog } from '../ActionLog';
import { formatClock } from '../format';
import { loadQueueSummaries } from '../queues';
import styles from '../staff.module.css';

export default async function StaffHomePage() {
  await requireStaff();
  const now = new Date();
  const [queues, recent] = await Promise.all([
    loadQueueSummaries(now),
    listStaffActions({ limit: 10 }),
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
