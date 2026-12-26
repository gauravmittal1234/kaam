import Link from 'next/link';
import { Badge, Card, CardBody, CardHeader } from '@/components/ui';
import { requireStaff } from '@/lib/auth/staff-request';
import { listReportQueue, REPORT_CATEGORY, type ReportCategory } from '@/modules/groups';
import { acknowledgeReportAction } from '../../actions';
import { DecisionForm } from '../../DecisionForm';
import { formatWhen } from '../../format';
import { Clock, Facts } from '../../parts';
import styles from '../../staff.module.css';

const LIMIT = 200;

export default async function StaffGroupReportsPage() {
  await requireStaff();
  const now = new Date();
  const reports = await listReportQueue({ now, limit: LIMIT });
  return (
    <Card>
      <CardHeader
        level={1}
        title="Group reports"
        subtitle="Most urgent first. Acknowledging emails the person who reported. Open a report to read it and decide; opening one is logged."
      />
      {reports.length === 0 ? <CardBody>None waiting.</CardBody> : null}
      <ul className={styles.rows}>
        {reports.map((report) => (
          <li key={report.reportId} className={styles.row} data-testid="group-report-row">
            <div className={styles.main}>
              <div className={styles.title}>
                <Link href={`/staff/groups/${report.reportId}`} prefetch={false}>
                  Report {report.reportId}
                </Link>
                <span>{REPORT_CATEGORY[report.category as ReportCategory]?.label}</span>
              </div>
              <Facts>
                <span>About a {report.targetKind}</span>
                <span>Made {formatWhen(report.createdAt)}</span>
                {report.isContentGone ? <span>Already gone from the group</span> : null}
              </Facts>
            </div>
            <div className={styles.side}>
              {report.needsDecision ? (
                <Clock label="Decide" dueAt={report.dueAt} now={now} />
              ) : (
                <Badge>Decided</Badge>
              )}
              {report.acknowledgedAt ? (
                <Badge tone="green">Acknowledged</Badge>
              ) : (
                <>
                  <Clock label="Acknowledge" dueAt={report.ackDueAt} now={now} />
                  <DecisionForm
                    action={acknowledgeReportAction}
                    values={{ reportId: report.reportId }}
                    submit="Acknowledge"
                    about={`report ${report.reportId}`}
                  />
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
      {reports.length === LIMIT ? (
        <div className={styles.pager}>
          Only the first {LIMIT} are shown. Decide some to see more.
        </div>
      ) : null}
    </Card>
  );
}
