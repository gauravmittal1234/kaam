import { redirect } from 'next/navigation';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  Field,
  Frame,
  PageHeader,
} from '@/components/ui';
import { requireStaff } from '@/lib/auth/staff-request';
import {
  listInsiderReports,
  listWaitingSessions,
  paymentsMode,
  type WaitingSession,
} from '@/modules/insiders';
import { formatPaise, PAYMENTS_NOTE, REPORT_CATEGORY_LABEL } from '@/modules/insiders/constants';
import { recordOpened } from '@/modules/staff';
import {
  closeInsiderReportAction,
  liftSuspensionAction,
  releaseHoldAction,
  suspendInsiderAction,
} from '../../actions';
import { DecisionForm } from '../../DecisionForm';
import { formatWhen, parsePageId } from '../../format';
import { Facts, Quote } from '../../parts';
import styles from '../../staff.module.css';

const WAITS_BECAUSE: Record<WaitingSession['reason'], string> = {
  disputed: 'The two do not agree on what happened.',
  move_unanswered:
    'The insider asked to move it and got no answer, and the candidate has not said what happened.',
  no_link: 'The insider gave no meeting link, and the candidate has not said what happened.',
  payment_unchecked: 'Its payment cannot be looked up while payments are off.',
};

export default async function StaffInsidersPage({ searchParams }: PageProps<'/staff/insiders'>) {
  const staff = await requireStaff();
  const wanted = (await searchParams).session;
  const sessionId = parsePageId(wanted);
  if (sessionId !== null) redirect(`/staff/insiders/sessions/${sessionId}`);
  // Private words of both sides: who read them is on the record.
  await recordOpened(staff, { action: 'insider.open_reports' });
  const [reports, waiting] = await Promise.all([listInsiderReports(), listWaitingSessions()]);
  return (
    <>
      <PageHeader title="Insiders" />
      <Frame
        kind="rail"
        right={
          <>
            <Card>
              <CardHeader
                title="Open a session"
                subtitle={PAYMENTS_NOTE[paymentsMode()] ?? undefined}
              />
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
              <CardHeader
                title="Let a suspended insider back"
                subtitle="The insider’s number is in the log, beside the suspension."
              />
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
                    required
                  />
                </DecisionForm>
              </CardBody>
            </Card>
          </>
        }
      >
        <Card>
          <CardHeader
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
                    {report.candidateSaysAbsent ? (
                      <span>Candidate: insider did not come</span>
                    ) : null}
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
          <CardHeader
            title="Sessions to decide"
            subtitle="Oldest first. Their money waits until a person decides."
          />
          {waiting.length === 0 ? <CardBody>None waiting.</CardBody> : null}
          <ul className={styles.rows}>
            {waiting.map((session) => (
              <li key={session.sessionId} className={styles.row} data-testid="waiting-session">
                <div className={styles.main}>
                  <div className={styles.title}>Session {session.sessionId}</div>
                  <p>{WAITS_BECAUSE[session.reason]}</p>
                  <Facts>
                    <span>Started {formatWhen(session.startsAt)}</span>
                    <span>Insider {session.insiderId}</span>
                    <span>Price {formatPaise(session.pricePaise)}</span>
                    {session.candidateSaysAbsent ? (
                      <span>Candidate: insider did not come</span>
                    ) : null}
                    {session.insiderObjected ? <span>Insider: “I was there”</span> : null}
                    {session.insiderSaysAbsent ? (
                      <span>Insider: candidate did not come</span>
                    ) : null}
                    {session.candidateObjected ? <span>Candidate: “I was there”</span> : null}
                    {session.hasFeedback ? <span>Candidate left feedback</span> : null}
                  </Facts>
                </div>
                <div className={styles.actions}>
                  {session.reason === 'payment_unchecked' ? (
                    <DecisionForm
                      action={releaseHoldAction}
                      values={{ sessionId: session.sessionId }}
                      submit="Yes, let it go"
                      confirm={{
                        open: 'Let the time go…',
                        text: 'The time can be booked again. If a payment is found later, it goes back in full.',
                      }}
                      about={`session ${session.sessionId}`}
                    />
                  ) : (
                    <ButtonLink
                      href={`/staff/insiders/sessions/${session.sessionId}`}
                      size="sm"
                      prefetch={false}
                    >
                      Decide
                    </ButtonLink>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </Frame>
    </>
  );
}
