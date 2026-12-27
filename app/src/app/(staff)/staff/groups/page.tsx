import Link from 'next/link';
import { Badge, Card, Icon, PageHeader, Popover, Stack } from '@/components/ui';
import { requireStaff } from '@/lib/auth/staff-request';
import { listReportQueue, REPORT_CATEGORY, type ReportCategory } from '@/modules/groups';
import { acknowledgeReportAction } from '../../actions';
import { DecisionForm } from '../../DecisionForm';
import { formatAge, formatWhen } from '../../format';
import { Cell, Clock, NoneWaiting, Table } from '../../parts';
import styles from '../../staff.module.css';

const LIMIT = 200;

export default async function StaffGroupReportsPage() {
  await requireStaff();
  const now = new Date();
  const reports = await listReportQueue({ now, limit: LIMIT });
  return (
    <Stack>
      <PageHeader
        title="Group reports"
        actions={
          <Popover title="How reports work">
            <p>The most urgent is first. Each has two time limits: to acknowledge and to decide.</p>
            <p>Acknowledging emails the person who reported. Opening a report is logged.</p>
          </Popover>
        }
      />
      {reports.length === 0 ? (
        <NoneWaiting>No report is waiting.</NoneWaiting>
      ) : (
        <Card>
          <Table label="Group reports" columns={['Reported for', 'Made', 'Decide', 'Acknowledge']}>
            {reports.map((report) => (
              <tr key={report.reportId} className={styles.opens} data-testid="group-report-row">
                <Cell kind="main">
                  <div className={styles.record}>
                    <span className={styles.logIcon}>
                      <Icon name="flag" size="sm" />
                    </span>
                    <span>
                      <strong>{REPORT_CATEGORY[report.category as ReportCategory]?.label}</strong>
                      <small>
                        <Link href={`/staff/groups/${report.reportId}`} prefetch={false}>
                          Report {report.reportId}
                        </Link>
                        , about a {report.targetKind}
                        {report.isContentGone ? ' that is already gone' : ''}
                      </small>
                    </span>
                  </div>
                </Cell>
                <Cell label="Made">
                  <time title={formatWhen(report.createdAt)}>
                    {formatAge(report.createdAt, now)} ago
                  </time>
                </Cell>
                <Cell label="Decide">
                  {report.needsDecision ? (
                    <Clock dueAt={report.dueAt} now={now} />
                  ) : (
                    <Badge>Decided</Badge>
                  )}
                </Cell>
                <Cell label="Acknowledge">
                  {report.acknowledgedAt ? (
                    <Badge tone="green">Acknowledged</Badge>
                  ) : (
                    <div className={styles.clockAct}>
                      <Clock dueAt={report.ackDueAt} now={now} />
                      <DecisionForm
                        action={acknowledgeReportAction}
                        values={{ reportId: report.reportId }}
                        submit="Acknowledge"
                        about={`report ${report.reportId}`}
                      />
                    </div>
                  )}
                </Cell>
              </tr>
            ))}
          </Table>
          {reports.length === LIMIT ? (
            <p className={styles.pager}>
              Only the first {LIMIT} are shown. Decide some to see more.
            </p>
          ) : null}
        </Card>
      )}
    </Stack>
  );
}
