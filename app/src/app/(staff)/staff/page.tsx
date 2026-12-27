import Link from 'next/link';
import { Badge, ButtonLink, Card, CardBody, CardHeader, Frame, PageHeader } from '@/components/ui';
import { requireStaff } from '@/lib/auth/staff-request';
import { summariseSpend } from '@/modules/ai-spend';
import { listStaffActions } from '@/modules/staff';
import { getConfig } from '@/lib/config';
import { ActionLog } from '../ActionLog';
import { formatClock } from '../format';
import { Cell, Table } from '../parts';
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
  const limit = getConfig().aiDollarsPerDay;
  const late = queues.reduce((sum, queue) => sum + queue.late, 0);
  const waiting = queues.reduce((sum, queue) => sum + queue.waiting, 0);
  return (
    <>
      <PageHeader
        title="Staff desk"
        subtitle={
          waiting === 0
            ? 'Nothing is waiting for a person.'
            : `${waiting} waiting for a person${late > 0 ? `, ${late} past the time limit` : ''}.`
        }
      />
      <Frame
        kind="rail"
        right={
          <Card data-testid="ai-spend">
            <CardHeader title="What Claude costs" />
            <CardBody className={styles.spend}>
              <p>
                <strong>{dollars(spend.today)}</strong> today, of {dollars(limit)}
              </p>
              <progress max={limit} value={spend.today} aria-label="Of the daily limit" />
              <p className={styles.quiet}>
                Interview preparation may use 60% of a day. This month: {dollars(spend.month)}.
              </p>
              {spend.tasks.length > 0 ? (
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
              ) : (
                <p>Nothing has been spent this month.</p>
              )}
            </CardBody>
          </Card>
        }
      >
        <Card>
          <CardHeader title="Queues" />
          <Table label="Queues" columns={['Queue', 'Waiting', 'Late', 'Next limit']}>
            {queues.map((queue) => (
              <tr key={queue.key} className={styles.opens} data-testid={`queue-${queue.key}`}>
                <Cell>
                  <Link href={queue.href} prefetch={false}>
                    {queue.label}
                  </Link>
                </Cell>
                <Cell label="Waiting" isNumber>
                  {queue.waiting > 0 ? (
                    <strong>{queue.waiting}</strong>
                  ) : (
                    <span className={styles.quiet}>0</span>
                  )}
                </Cell>
                <Cell label="Late" isEmpty={queue.late === 0}>
                  {queue.late > 0 ? (
                    <Badge tone="red">{queue.late} overdue</Badge>
                  ) : (
                    <span className={styles.quiet}>None</span>
                  )}
                </Cell>
                <Cell label="Next limit" isEmpty={!queue.nextDue}>
                  {queue.nextDue ? (
                    formatClock(queue.nextDue, now).text
                  ) : (
                    <span className={styles.quiet}>None</span>
                  )}
                </Cell>
              </tr>
            ))}
          </Table>
        </Card>
        <Card>
          <CardHeader
            title="Latest actions"
            actions={
              <ButtonLink href="/staff/log" size="sm" prefetch={false}>
                Full log
              </ButtonLink>
            }
          />
          {recent.length > 0 ? <ActionLog rows={recent} /> : <CardBody>Nothing yet.</CardBody>}
        </Card>
      </Frame>
    </>
  );
}
