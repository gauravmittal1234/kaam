import Link from 'next/link';
import { Badge, Card, PageHeader } from '@/components/ui';
import { requireStaff } from '@/lib/auth/staff-request';
import { listReportQueue, REPORT_CATEGORY, type ReportCategory } from '@/modules/groups';
import { acknowledgeReportAction } from '../../actions';
import { DecisionForm } from '../../DecisionForm';
import { formatWhen } from '../../format';
import { Cell, Clock, NoneWaiting, Table } from '../../parts';
import styles from '../../staff.module.css';

const LIMIT = 200;

export default async function StaffGroupReportsPage() {
  await requireStaff();
  const now = new Date();
  const reports = await listReportQueue({ now, limit: LIMIT });
  return (
    <>
      <PageHeader
        title="Group reports"
        subtitle="Most urgent first. Acknowledging emails the person who reported. Opening a report is logged."
      />
      {reports.length === 0 ? (
        <NoneWaiting>None waiting.</NoneWaiting>
      ) : (
        <Card>
          <Table
            label="Group reports"
            columns={['Report', 'About', 'Made', 'Decide by', 'Acknowledge by']}
          >
            {reports.map((report) => (
              <tr key={report.reportId} data-testid="group-report-row">
                <Cell>
                  <span>
                    <Link href={`/staff/groups/${report.reportId}`} prefetch={false}>
                      Report {report.reportId}
                    </Link>
                    <small>{REPORT_CATEGORY[report.category as ReportCategory]?.label}</small>
                  </span>
                </Cell>
                <Cell label="About">
                  <span>
                    A {report.targetKind}
                    {report.isContentGone ? <small>Already gone from the group</small> : null}
                  </span>
                </Cell>
                <Cell label="Made" isNumber>
                  {formatWhen(report.createdAt)}
                </Cell>
                <Cell label="Decide by">
                  {report.needsDecision ? (
                    <Clock dueAt={report.dueAt} now={now} />
                  ) : (
                    <Badge>Decided</Badge>
                  )}
                </Cell>
                <Cell label="Acknowledge by">
                  {report.acknowledgedAt ? (
                    <Badge tone="green">Acknowledged</Badge>
                  ) : (
                    <div className={styles.decide}>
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
            <div className={styles.pager}>
              Only the first {LIMIT} are shown. Decide some to see more.
            </div>
          ) : null}
        </Card>
      )}
    </>
  );
}
