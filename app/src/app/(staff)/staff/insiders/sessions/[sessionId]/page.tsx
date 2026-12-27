import { notFound } from 'next/navigation';
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  Field,
  Frame,
  PageHeader,
  SelectField,
} from '@/components/ui';
import { requireStaff } from '@/lib/auth/staff-request';
import { isAppError } from '@/lib/errors';
import { getSessionForStaff, paymentsMode } from '@/modules/insiders';
import { formatPaise, PAYMENTS_NOTE, type SessionStatus } from '@/modules/insiders/constants';
import { adjustSessionAction, settleSessionAction } from '../../../../actions';
import { DecisionForm } from '../../../../DecisionForm';
import { formatWhen, parsePageId } from '../../../../format';
import { FactList } from '../../../../parts';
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
  return (
    <>
      <PageHeader
        back={{ href: '/staff/insiders', label: 'Insiders' }}
        title={`Session ${id}`}
        subtitle={PAYMENTS_NOTE[paymentsMode()] ?? undefined}
      />
      <Frame
        kind="work"
        right={
          <Card>
            <CardHeader title={session.settled ? 'Settled' : 'Decide'} />
            <CardBody className={styles.decide}>
              {session.settled ? (
                <p data-testid="settled">
                  Refund {formatPaise(session.settled.refundPaise)}, payout{' '}
                  {formatPaise(session.settled.payoutPaise)}.
                </p>
              ) : null}
              {session.status === 'confirmed' && !session.settled ? (
                <DecisionForm
                  action={settleSessionAction}
                  values={{ sessionId: id }}
                  submit="Yes, settle it"
                  confirm={{
                    open: 'Settle…',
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
              ) : (
                <p>There is nothing to settle.</p>
              )}
            </CardBody>
          </Card>
        }
      >
        <Card>
          <CardBody className={styles.page}>
            <div className={styles.badges}>
              <Badge tone={session.settled ? 'green' : 'neutral'}>{STATUS[session.status]}</Badge>
              {session.candidateSaysAbsent ? (
                <Badge tone="amber">Candidate: the insider did not come</Badge>
              ) : null}
              {session.insiderSaysAbsent ? (
                <Badge tone="amber">Insider: the candidate did not come</Badge>
              ) : null}
            </div>
            <FactList
              items={[
                ['Starts', formatWhen(session.startsAt)],
                ['Length', `${session.minutes} minutes`],
                ['Insider', session.insiderId],
                ['Price', formatPaise(session.pricePaise)],
                ['Insider’s share', formatPaise(session.payoutPaise)],
              ]}
            />
          </CardBody>
        </Card>
      </Frame>
    </>
  );
}
