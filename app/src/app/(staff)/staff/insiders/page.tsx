import { redirect } from 'next/navigation';
import { Badge, Button, ButtonLink, Card, CardBody, CardHeader, Field } from '@/components/ui';
import { requireStaff } from '@/lib/auth/staff-request';
import { listInsiderReports } from '@/modules/insiders';
import { PAYMENTS_NOT_LIVE, REPORT_CATEGORY_LABEL } from '@/modules/insiders/constants';
import { recordOpened } from '@/modules/staff';
import {
  closeInsiderReportAction,
  liftSuspensionAction,
  suspendInsiderAction,
} from '../../actions';
import { DecisionForm } from '../../DecisionForm';
import { formatWhen, parsePageId } from '../../format';
import { Facts, Quote } from '../../parts';
import styles from '../../staff.module.css';

export default async function StaffInsidersPage({ searchParams }: PageProps<'/staff/insiders'>) {
  const staff = await requireStaff();
  const wanted = (await searchParams).session;
  const sessionId = parsePageId(wanted);
  if (sessionId !== null) redirect(`/staff/insiders/sessions/${sessionId}`);
  // Private words of both sides: who read them is on the record.
  await recordOpened(staff, { action: 'insider_reports.open' });
  const reports = await listInsiderReports();
  return (
    <>
      <Card>
        <CardHeader
          level={1}
          title="Insider reports"
          subtitle="Oldest first. Settle the session, if there is one, before you close the report."
        />
        {reports.length === 0 ? <CardBody>None waiting.</CardBody> : null}
        <ul className={styles.rows}>
          {reports.map((report) => (
            <li key={report.id} className={styles.row} data-testid="insider-report">
              <div className={styles.main}>
                <div className={styles.title}>
                  Report {report.id}: {REPORT_CATEGORY_LABEL[report.category]}
                </div>
                <Facts>
                  <span>Made {formatWhen(report.createdAt)}</span>
                  <span>
                    By person {report.reporterUserId}, about person {report.aboutUserId}
                  </span>
                  {report.insiderId ? <span>Insider {report.insiderId}</span> : null}
                  {report.candidateSaysAbsent ? <span>Candidate: insider did not come</span> : null}
                  {report.insiderSaysAbsent ? <span>Insider: candidate did not come</span> : null}
                </Facts>
                {report.details ? <Quote>{report.details}</Quote> : null}
              </div>
              <div className={styles.side}>
                {report.isSuspended ? <Badge tone="red">Insider suspended</Badge> : null}
                {report.sessionId ? (
                  <ButtonLink
                    href={`/staff/insiders/sessions/${report.sessionId}`}
                    size="sm"
                    variant="quiet"
                    prefetch={false}
                  >
                    Session {report.sessionId}
                  </ButtonLink>
                ) : null}
              </div>
              <div className={styles.actions}>
                <DecisionForm
                  action={closeInsiderReportAction}
                  values={{ reportId: report.id, resolution: 'action_taken' }}
                  submit="Close: action taken"
                  about={`report ${report.id}`}
                />
                <DecisionForm
                  action={closeInsiderReportAction}
                  values={{ reportId: report.id, resolution: 'no_action' }}
                  submit="Close: nothing to do"
                  variant="quiet"
                  about={`report ${report.id}`}
                />
                {report.insiderId && !report.isSuspended ? (
                  <DecisionForm
                    action={suspendInsiderAction}
                    values={{ insiderId: report.insiderId }}
                    submit="Yes, suspend"
                    confirm={{
                      open: 'Suspend the insider…',
                      text: 'They are hidden at once, and every session they have coming is cancelled with a full refund. Letting them back does not bring those sessions back.',
                    }}
                    about={`insider ${report.insiderId}`}
                  >
                    <Field
                      label="Reason, for our own record"
                      name="reason"
                      minLength={3}
                      maxLength={200}
                      autoComplete="off"
                      required
                    />
                  </DecisionForm>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </Card>
      <Card>
        <CardHeader title="Open a session" subtitle={PAYMENTS_NOT_LIVE} />
        <CardBody>
          <form method="get" className={styles.form}>
            <Field
              label="Session number"
              name="session"
              inputMode="numeric"
              autoComplete="off"
              error={wanted === undefined ? null : 'Give a session’s number.'}
              required
            />
            <Button type="submit" size="sm" variant="quiet">
              Open
            </Button>
          </form>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Let a suspended insider back" />
        <CardBody>
          <DecisionForm
            action={liftSuspensionAction}
            values={{}}
            submit="Lift the suspension"
            variant="quiet"
            about="of an insider"
          >
            <Field
              label="Insider number"
              name="insiderId"
              inputMode="numeric"
              autoComplete="off"
              hint="It is in the log, beside the suspension."
              required
            />
          </DecisionForm>
        </CardBody>
      </Card>
    </>
  );
}
