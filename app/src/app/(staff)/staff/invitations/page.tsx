import Link from 'next/link';
import { Card, PageHeader, Stack } from '@/components/ui';
import { requireStaff } from '@/lib/auth/staff-request';
import { listInvitationReports } from '@/modules/people';
import { REPORT_LABEL } from '@/modules/people/types';
import { settleInvitationReportAction } from '../../actions';
import { DecisionForm } from '../../DecisionForm';
import { formatAge, formatWhen } from '../../format';
import { Cell, NoneWaiting, Quote, Table } from '../../parts';
import styles from '../../staff.module.css';

/** Invitations a candidate reported. Who reported it is not on this page. */
export default async function StaffInvitationsPage() {
  await requireStaff();
  const reports = await listInvitationReports();
  const now = new Date();
  return (
    <Stack>
      <PageHeader title="Reported invitations" />
      <p className={styles.about}>
        Notes hiring teams sent to people they found. Put the company on hold from its own page
        first, if the note calls for it. The company is already hidden from whoever reported it.
      </p>
      {reports.length === 0 ? (
        <NoneWaiting>No invitation is reported.</NoneWaiting>
      ) : (
        <Card>
          <Table
            label="Reported invitations"
            columns={['Company', 'What they wrote', 'Reported', '']}
          >
            {reports.map((report) => (
              <tr key={report.invitationId} data-testid="invitation-report">
                <Cell kind="main">
                  <Link href={`/staff/companies/${report.companyId}`} prefetch={false}>
                    {report.companyName}
                  </Link>
                  <small>{report.roleTitle}</small>
                </Cell>
                <Cell>
                  {report.reason ? <strong>{REPORT_LABEL[report.reason]}</strong> : null}
                  <Quote>{report.note}</Quote>
                </Cell>
                <Cell label="Reported">
                  {report.reportedAt ? (
                    <time
                      dateTime={report.reportedAt.toISOString()}
                      title={formatWhen(report.reportedAt)}
                    >
                      {formatAge(report.reportedAt, now)}
                    </time>
                  ) : null}
                </Cell>
                <Cell>
                  <DecisionForm
                    action={settleInvitationReportAction}
                    values={{ invitationId: report.invitationId }}
                    submit="Settled"
                    about={`report ${report.invitationId}`}
                  />
                </Cell>
              </tr>
            ))}
          </Table>
        </Card>
      )}
    </Stack>
  );
}
