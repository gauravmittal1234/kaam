import { notFound } from 'next/navigation';
import { BackLink, Badge, Card, Field, SelectField, Stack } from '@/components/ui';
import { requireStaff } from '@/lib/auth/staff-request';
import { isAppError } from '@/lib/errors';
import { getSessionForStaff, paymentsMode } from '@/modules/insiders';
import { formatPaise, PAYMENTS_NOTE, type SessionStatus } from '@/modules/insiders/constants';
import { adjustSessionAction, settleSessionAction } from '../../../../actions';
import { DecisionForm } from '../../../../DecisionForm';
import { formatWhen, parsePageId } from '../../../../format';
import styles from '../../../../staff.module.css';

const STATUS: Record<SessionStatus, string> = {
  held: 'Held, not paid for',
  expired: 'Never paid for',
  confirmed: 'Booked, not settled',
  completed: 'Took place',
  cancelled: 'Cancelled',
  candidate_no_show: 'The candidate did not come',
  insider_no_show: 'The insider did not come',
};

export default async function StaffSessionPage({
  params,
}: PageProps<'/staff/insiders/sessions/[sessionId]'>) {
  await requireStaff();
  const id = parsePageId((await params).sessionId);
  if (id === null) notFound();
  const session = await getSessionForStaff(id).catch((error: unknown) => {
    if (isAppError(error) && error.code === 'not_found') notFound();
    throw error;
  });
  const about = `session ${id}`;
  const said = [
    session.candidateSaysAbsent ? 'Candidate: the insider did not come' : null,
    session.insiderSaysAbsent ? 'Insider: the candidate did not come' : null,
  ].filter((line) => line !== null);
  return (
    <Stack>
      <header className={styles.recordHead}>
        <BackLink href="/staff/insiders" label="Insiders" />
        <div>
          <div>
            <h1>Session {id}</h1>
            <p>
              <Badge tone={session.settled ? 'green' : 'neutral'}>{STATUS[session.status]}</Badge>
              <span>{formatWhen(session.startsAt)}</span>
              <span>{session.minutes} minutes</span>
            </p>
          </div>
          <div className={styles.buttons}>
            {session.status === 'confirmed' && !session.settled ? (
              <DecisionForm
                action={settleSessionAction}
                values={{ sessionId: id }}
                submit="Yes, settle it"
                variant="primary"
                confirm={{
                  open: 'Settle…',
                  title: `Settle session ${id}?`,
                  text: 'The refund policy sets the refund and the payout from what happened. What happened cannot be changed afterwards; the amounts can be corrected.',
                }}
                about={about}
              >
                <SelectField label="What happened" name="cause" defaultValue="" required>
                  <option value="" disabled>
                    Choose what happened
                  </option>
                  <option value="completed">It took place</option>
                  <option value="candidate_no_show">The candidate did not come</option>
                  <option value="insider_no_show">The insider did not come</option>
                  <option value="rolish_cancelled">Rolish cancels it</option>
                </SelectField>
              </DecisionForm>
            ) : session.settled ? (
              <DecisionForm
                action={adjustSessionAction}
                values={{ sessionId: id }}
                submit="Yes, set these totals"
                confirm={{
                  open: 'Correct the amounts…',
                  title: `Correct the amounts of session ${id}?`,
                  text: 'Give the new totals, not the difference. A refund can only grow: it cannot be taken back.',
                }}
                about={about}
              >
                <Field
                  label="Refund in total, in rupees"
                  name="refund"
                  inputMode="numeric"
                  autoComplete="off"
                  defaultValue={Math.round(session.settled.refundPaise / 100)}
                  required
                />
                <Field
                  label="Payout in total, in rupees"
                  name="payout"
                  inputMode="numeric"
                  autoComplete="off"
                  defaultValue={Math.round(session.settled.payoutPaise / 100)}
                  required
                />
              </DecisionForm>
            ) : null}
          </div>
        </div>
      </header>
      <Card>
        <div className={styles.case}>
          <section className={styles.quoted}>
            <h2>What the two of them say</h2>
            {said.length > 0 ? (
              <ul className={styles.said}>
                {said.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            ) : (
              <p className={styles.quiet}>Neither has said that the other did not come.</p>
            )}
          </section>
          <dl className={styles.money} data-testid={session.settled ? 'settled' : undefined}>
            <div>
              <dt>Price</dt>
              <dd>{formatPaise(session.pricePaise)}</dd>
            </div>
            <div>
              <dt>Insider’s share</dt>
              <dd>{formatPaise(session.payoutPaise)}</dd>
            </div>
            <div>
              <dt>Refund</dt>
              <dd>
                {session.settled ? formatPaise(session.settled.refundPaise) : 'Not settled yet'}
              </dd>
            </div>
            <div>
              <dt>Payout</dt>
              <dd>
                {session.settled ? formatPaise(session.settled.payoutPaise) : 'Not settled yet'}
              </dd>
            </div>
          </dl>
          <p className={styles.quiet}>
            Insider {session.insiderId}. {PAYMENTS_NOTE[paymentsMode()]}
          </p>
        </div>
      </Card>
    </Stack>
  );
}
