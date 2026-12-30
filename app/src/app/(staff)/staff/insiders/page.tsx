import Link from 'next/link';
import {
  Avatar,
  Badge,
  ButtonLink,
  Card,
  CardHeader,
  Field,
  Icon,
  PageHeader,
  SelectField,
  Stack,
  Tabs,
} from '@/components/ui';
import { requireStaff } from '@/lib/auth/staff-request';
import {
  findInsiders,
  listInsiderReports,
  listOwed,
  listPayouts,
  listReportNames,
  listWaitingSessions,
  paymentsMode,
  payoutsMode,
  type InsiderReport,
  type OwedView,
  type ReportNames,
  type StaffPayout,
  type WaitingSession,
} from '@/modules/insiders';
import { formatPaise, PAYMENTS_NOTE, REPORT_CATEGORY_LABEL } from '@/modules/insiders/constants';
import { recordOpened } from '@/modules/staff';
import {
  closeInsiderReportAction,
  liftSuspensionAction,
  payInsiderAction,
  releaseHoldAction,
  suspendInsiderAction,
} from '../../actions';
import { DecisionForm } from '../../DecisionForm';
import { formatAge, formatWhen } from '../../format';
import { Cell, NoneWaiting, Quote, Search, Table } from '../../parts';
import styles from '../../staff.module.css';

const WAITS_BECAUSE: Record<WaitingSession['reason'], string> = {
  disputed: 'The two do not agree on what happened.',
  move_unanswered:
    'The insider asked to move it and got no answer, and the candidate has not said what happened.',
  no_link: 'The insider gave no meeting link, and the candidate has not said what happened.',
  payment_unchecked: 'Its payment cannot be looked up while payments are off.',
};

const VIEWS = ['reports', 'sessions', 'payouts', 'suspended'] as const;
type View = (typeof VIEWS)[number];
const ABOUT: Record<View, string> = {
  reports: 'Settle the session, if there is one, before you close the report.',
  sessions: 'The money of these waits until a person decides.',
  payouts:
    'Everything settled goes out on Mondays from ten. An account is never shown here, only its last characters.',
  suspended: 'Hidden from candidates until you let them back.',
};

/** What each side said about who came, for a report or a session. */
function Said({
  candidateSaysAbsent,
  insiderSaysAbsent,
  candidateObjected,
  insiderObjected,
}: {
  candidateSaysAbsent: boolean;
  insiderSaysAbsent: boolean;
  candidateObjected?: boolean;
  insiderObjected?: boolean;
}) {
  const lines = [
    candidateSaysAbsent ? 'Candidate: insider did not come' : null,
    insiderObjected ? 'Insider: “I was there”' : null,
    insiderSaysAbsent ? 'Insider: candidate did not come' : null,
    candidateObjected ? 'Candidate: “I was there”' : null,
  ].filter((line) => line !== null);
  if (lines.length === 0) return null;
  return (
    <ul className={styles.said}>
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}

/** Until the session is settled the report cannot be closed: they disagree about who came. */
const mustSettleFirst = (report: InsiderReport, now: Date): boolean =>
  report.sessionStatus === 'confirmed' &&
  ((report.category === 'absence' && report.startsAt !== null && report.startsAt <= now) ||
    report.candidateObjected ||
    report.insiderObjected);

/** One side of a report, by name, with what they are on Rolish under it. */
function Side({ person, verb }: { person: ReportNames['by']; verb: string }) {
  const { name, insider } = person;
  const shown = name ?? 'No name given';
  return (
    <div className={styles.side}>
      <Avatar name={shown} />
      <span>
        <small>{verb}</small>
        <b>{shown}</b>
        <small>
          {insider
            ? `Insider${insider.companyName ? ` at ${insider.companyName}` : ''}`
            : 'Candidate'}
        </small>
      </span>
    </div>
  );
}

function Sides({ names }: { names: ReportNames | undefined }) {
  if (!names) return null;
  return (
    <div className={styles.sides}>
      <Side person={names.by} verb="Reported by" />
      <Icon name="next" size="sm" />
      <Side person={names.about} verb="About" />
    </div>
  );
}

export default async function StaffInsidersPage({ searchParams }: PageProps<'/staff/insiders'>) {
  const staff = await requireStaff();
  // Private words of both sides: who read them is on the record.
  await recordOpened(staff, { action: 'insider.open_reports' });
  const query = await searchParams;
  const text = typeof query.company === 'string' ? query.company.trim().slice(0, 120) : '';
  const view = VIEWS.find((item) => item === query.show) ?? 'reports';
  const [reports, waiting, suspended, owed, payouts, found] = await Promise.all([
    listInsiderReports(),
    listWaitingSessions(),
    findInsiders(),
    listOwed(),
    !text && view === 'payouts' ? listPayouts() : [],
    text ? findInsiders(text) : [],
  ]);
  const names = await listReportNames(
    !text && view === 'reports' ? reports.map(({ id }) => id) : [],
  );
  const now = new Date();
  const insiders = text ? found : suspended;
  const tab = (value: View, label: string, count: number) => ({
    value,
    label,
    count,
    href: value === 'reports' ? '/staff/insiders' : `/staff/insiders?show=${value}`,
  });
  return (
    <Stack>
      <PageHeader
        title="Insiders"
        subtitle={PAYMENTS_NOTE[paymentsMode()] ?? undefined}
        actions={
          <Search
            action="/staff/insiders"
            name="company"
            label="Find insiders by company"
            value={text}
          />
        }
      />
      {text ? (
        <p className={styles.about}>
          {found.length === 0
            ? `No insider works at a company called “${text}”.`
            : `Insiders at companies called something like “${text}”.`}{' '}
          <Link href="/staff/insiders">Back to the queue</Link>
        </p>
      ) : (
        <>
          <Tabs
            isMenuOnPhone
            label="Which queue"
            current={view}
            options={[
              tab('reports', 'Reports', reports.length),
              tab('sessions', 'Sessions to decide', waiting.length),
              tab('payouts', 'Payouts', owed.length),
              tab('suspended', 'Suspended', suspended.length),
            ]}
          />
          <p className={styles.about}>{ABOUT[view]}</p>
        </>
      )}

      {!text && view === 'reports' ? (
        reports.length === 0 ? (
          <NoneWaiting>No report is waiting.</NoneWaiting>
        ) : (
          <ul className={styles.cases}>
            {reports.map((report) => (
              <li key={report.id} data-testid="insider-report">
                <Card>
                  <div className={styles.case}>
                    <header>
                      <h2>{REPORT_CATEGORY_LABEL[report.category]}</h2>
                      {report.isSuspended ? <Badge tone="red">Insider suspended</Badge> : null}
                      <p>
                        <span>Report {report.id}</span>
                        <time title={formatWhen(report.createdAt)}>
                          {formatAge(report.createdAt, now)} ago
                        </time>
                        {report.sessionId ? (
                          <Link
                            href={`/staff/insiders/sessions/${report.sessionId}`}
                            prefetch={false}
                          >
                            Session {report.sessionId}
                          </Link>
                        ) : null}
                      </p>
                    </header>
                    <Sides names={names.get(report.id)} />
                    {report.details ? <Quote>{report.details}</Quote> : null}
                    <Said {...report} />
                  </div>
                  <div className={styles.decisions}>
                    {report.sessionId && mustSettleFirst(report, now) ? (
                      <ButtonLink
                        href={`/staff/insiders/sessions/${report.sessionId}`}
                        size="sm"
                        prefetch={false}
                      >
                        Settle the session first
                      </ButtonLink>
                    ) : null}
                    <DecisionForm
                      action={closeInsiderReportAction}
                      values={{ reportId: report.id }}
                      variant={mustSettleFirst(report, now) ? 'ghost' : 'outline'}
                      submit="Close it"
                      confirm={{
                        open: 'Close the report…',
                        title: `Close report ${report.id}?`,
                        text: 'It leaves this list. Say how it ended, for our own record.',
                      }}
                      about={`report ${report.id}`}
                    >
                      <SelectField label="How it ended" name="resolution" defaultValue="" required>
                        <option value="" disabled>
                          Choose one
                        </option>
                        <option value="action_taken">We did something about it</option>
                        <option value="no_action">There was nothing to do</option>
                      </SelectField>
                    </DecisionForm>
                    {report.insiderId && !report.isSuspended ? (
                      <DecisionForm
                        action={suspendInsiderAction}
                        values={{ insiderId: report.insiderId }}
                        submit="Yes, suspend"
                        variant="ghost"
                        confirm={{
                          open: 'Suspend the insider…',
                          title: 'Suspend this insider?',
                          text: 'They are hidden at once, and every session they have coming is cancelled with a full refund. Letting them back does not bring those sessions back.',
                          isDestructive: true,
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
                </Card>
              </li>
            ))}
          </ul>
        )
      ) : null}

      {!text && view === 'sessions' ? (
        waiting.length === 0 ? (
          <NoneWaiting>No session waits for a decision.</NoneWaiting>
        ) : (
          <Card>
            <Table label="Sessions to decide" columns={['Session', 'Why it waits', 'Price', '']}>
              {waiting.map((session) => (
                <tr key={session.sessionId} data-testid="waiting-session">
                  <Cell kind="main">
                    <span>
                      <Link href={`/staff/insiders/sessions/${session.sessionId}`} prefetch={false}>
                        Session {session.sessionId}
                      </Link>
                      <small>Started {formatWhen(session.startsAt)}</small>
                    </span>
                  </Cell>
                  <Cell>
                    <div>
                      {WAITS_BECAUSE[session.reason]}
                      <Said {...session} />
                      {session.hasFeedback ? <small>The candidate left feedback.</small> : null}
                    </div>
                  </Cell>
                  <Cell label="Price" isNumber>
                    {formatPaise(session.pricePaise)}
                  </Cell>
                  <Cell kind="actions">
                    {session.reason === 'payment_unchecked' ? (
                      <DecisionForm
                        action={releaseHoldAction}
                        values={{ sessionId: session.sessionId }}
                        submit="Yes, let it go"
                        confirm={{
                          open: 'Let the time go…',
                          title: 'Let this time go?',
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
                  </Cell>
                </tr>
              ))}
            </Table>
          </Card>
        )
      ) : null}

      {!text && view === 'payouts' ? <Payouts owed={owed} payouts={payouts} /> : null}

      {!text && view === 'suspended' && suspended.length === 0 ? (
        <NoneWaiting>Nobody is suspended.</NoneWaiting>
      ) : null}
      {insiders.length > 0 && (text || view === 'suspended') ? (
        <Card>
          <Table label="Insiders" columns={['Insider', 'Sessions', 'Status', '']}>
            {insiders.map((insider) => (
              <tr key={insider.insiderId} data-testid="insider-found">
                <Cell kind="main">
                  <div className={styles.record}>
                    <Avatar name={insider.firstName} />
                    <span>
                      <strong>{insider.firstName}</strong>
                      <small>
                        {[insider.roleTitle, insider.companyName].filter(Boolean).join(', ')}
                      </small>
                    </span>
                  </div>
                </Cell>
                <Cell label="Sessions" isNumber>
                  {insider.sessions}
                </Cell>
                <Cell>
                  {insider.isSuspended ? (
                    <Badge tone="red">Suspended</Badge>
                  ) : (
                    <Badge tone="green">Active</Badge>
                  )}
                </Cell>
                <Cell kind="actions">
                  {insider.lastSessionId ? (
                    <ButtonLink
                      href={`/staff/insiders/sessions/${insider.lastSessionId}`}
                      size="sm"
                      variant="ghost"
                      prefetch={false}
                    >
                      Newest session
                    </ButtonLink>
                  ) : null}
                  {insider.isSuspended ? (
                    <DecisionForm
                      action={liftSuspensionAction}
                      values={{ insiderId: insider.insiderId }}
                      submit="Lift the suspension"
                      about={`of ${insider.firstName}`}
                    />
                  ) : null}
                </Cell>
              </tr>
            ))}
          </Table>
        </Card>
      ) : null}
    </Stack>
  );
}

const BLOCK: Record<OwedView['block'], { text: string; tone: 'green' | 'amber' | 'red' }> = {
  ready: { text: 'Goes out on Monday', tone: 'green' },
  sending: { text: 'On its way', tone: 'green' },
  no_details: { text: 'No details yet. They were asked', tone: 'amber' },
  new_details: { text: 'New details, waiting a day', tone: 'amber' },
  suspended: { text: 'Suspended. Waits for you', tone: 'red' },
  failed: { text: 'The bank refused the last one', tone: 'red' },
};
const PAYOUT: Record<StaffPayout['status'], { text: string; tone: 'green' | 'amber' | 'red' }> = {
  sending: { text: 'On its way', tone: 'amber' },
  sent: { text: 'Sent', tone: 'green' },
  sent_by_hand: { text: 'Sent by hand', tone: 'green' },
  failed: { text: 'Failed, back in the balance', tone: 'red' },
};

/** Who is owed what, and what went out. */
function Payouts({ owed, payouts }: { owed: OwedView[]; payouts: StaffPayout[] }) {
  const isOff = payoutsMode() === 'off';
  return (
    <>
      <Card>
        <CardHeader
          title="Owed now"
          {...(isOff ? { subtitle: 'Payouts are switched off, so balances wait.' } : {})}
        />
        {owed.length === 0 ? (
          <NoneWaiting>Nobody is owed anything.</NoneWaiting>
        ) : (
          <Table label="Owed now" columns={['Insider', 'Owed', 'Where it goes', 'State', '']}>
            {owed.map((one) => {
              const name = one.firstName ?? 'Former insider';
              const canPay = !isOff && ['ready', 'suspended', 'failed'].includes(one.block);
              return (
                <tr key={one.userId} data-testid="owed">
                  <Cell kind="main">
                    <span>
                      <strong>{name}</strong>
                      <small>Person {one.userId}</small>
                    </span>
                  </Cell>
                  <Cell label="Owed" isNumber>
                    {formatPaise(one.owedPaise)}
                  </Cell>
                  <Cell>{one.shown ?? 'Not set'}</Cell>
                  <Cell>
                    <Badge tone={BLOCK[one.block].tone}>{BLOCK[one.block].text}</Badge>
                  </Cell>
                  <Cell kind="actions">
                    {canPay ? (
                      <DecisionForm
                        action={payInsiderAction}
                        values={{ userId: one.userId }}
                        submit={`Yes, send ${formatPaise(one.owedPaise)}`}
                        confirm={{
                          open: 'Send it now…',
                          title: `Send ${formatPaise(one.owedPaise)} to ${name}?`,
                          text: `It goes to ${one.shown ?? ''} now and not on Monday. Money that was sent cannot be called back.`,
                        }}
                        about={`to person ${one.userId}`}
                      />
                    ) : null}
                  </Cell>
                </tr>
              );
            })}
          </Table>
        )}
      </Card>
      <Card>
        <CardHeader title="Payouts" subtitle="The newest 50." />
        {payouts.length === 0 ? (
          <NoneWaiting>Nothing has been sent yet.</NoneWaiting>
        ) : (
          <Table label="Payouts" columns={['Payout', 'Amount', 'Went to', 'State']}>
            {payouts.map((one) => (
              <tr key={one.id} data-testid="payout">
                <Cell kind="main">
                  <span>
                    <strong>Payout {one.id}</strong>
                    <small>
                      Person {one.userId}, {formatWhen(one.at)}
                      {one.isLive ? '' : ', test'}
                    </small>
                  </span>
                </Cell>
                <Cell label="Amount" isNumber>
                  {formatPaise(one.amountPaise)}
                </Cell>
                <Cell>{one.shown || 'Erased'}</Cell>
                <Cell>
                  <Badge tone={PAYOUT[one.status].tone}>{PAYOUT[one.status].text}</Badge>
                </Cell>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
