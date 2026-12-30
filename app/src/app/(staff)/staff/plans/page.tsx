import { Badge, PageHeader, SelectField, Stack } from '@/components/ui';
import { requireStaff } from '@/lib/auth/staff-request';
import { listPaymentProblems, type PaymentProblem } from '@/modules/payment-problems';
import {
  countPlacesLeft,
  countWishes,
  END_REASONS,
  formatRupees,
  isFoundingOpen,
  isWaitingForRefund,
  lastDayOf,
  listFounding,
  listPassesForStaff,
  planName,
  refundChoices,
  type FoundingRow,
  type PassRow,
  type RefundChoices,
} from '@/modules/plans';
import {
  answerRefundAction,
  endFoundingAction,
  retryPaymentAction,
  settlePaymentAction,
} from '../../actions';
import { DecisionForm } from '../../DecisionForm';
import { formatWhen } from '../../format';
import { Cell, NoneWaiting, Part, Table } from '../../parts';

const COLUMNS = ['Pass', 'Paid', 'State', ''];

/** Passes people paid for: who waits for an answer about their money, then the rest. */
export default async function StaffPlansPage() {
  await requireStaff();
  const now = new Date();
  const passes = await Promise.all(
    (await listPassesForStaff({ limit: 100 })).map(async (pass) => ({
      pass,
      choices: await refundChoices(pass, { now }),
    })),
  );
  const [problems, founding, placesLeft, wishes] = await Promise.all([
    listPaymentProblems(),
    listFounding({ now }),
    countPlacesLeft(),
    countWishes(),
  ]);
  const waiting = passes.filter(({ pass }) => isWaitingForRefund(pass));
  const rest = passes.filter(({ pass }) => !isWaitingForRefund(pass));
  return (
    <Stack>
      <PageHeader
        title="Payments and passes"
        subtitle="The rule people were shown: a pass nobody has used is refunded in full within 7 days. Anything else, you decide."
      />
      <Part
        title="Payments that need a person"
        help="What the worker could not finish by itself. It keeps trying, and a line leaves by itself when a try works."
        data-testid="payment-problems"
      >
        {problems.length === 0 ? (
          <NoneWaiting>Every payment and refund is where it should be.</NoneWaiting>
        ) : (
          <Table
            label="Payments that need a person"
            columns={['Payment', 'What we know', 'Since', '']}
          >
            {problems.map((problem) => (
              <ProblemLine key={problem.id} problem={problem} />
            ))}
          </Table>
        )}
      </Part>
      <Part title="Asked for a refund" help="Oldest passes last. The answer goes by email.">
        {waiting.length === 0 ? (
          <NoneWaiting>Nobody is waiting for an answer.</NoneWaiting>
        ) : (
          <Table label="Asked for a refund" columns={COLUMNS}>
            {waiting.map((row) => (
              <PassLine key={row.pass.id} {...row} now={now} />
            ))}
          </Table>
        )}
      </Part>
      {isFoundingOpen(now) || founding.length > 0 ? (
        <Part
          title={`Founding companies: ${founding.length} of ${founding.length + placesLeft} places taken`}
          help="Six months free for an answer to each applicant within 5 working days. A place that ends is not given again. An answer is a message, a next stage or a no."
          data-testid="founding-companies"
        >
          {founding.length === 0 ? (
            <NoneWaiting>No company has taken a place yet.</NoneWaiting>
          ) : (
            <Table
              label="Founding companies"
              columns={['Company', 'Answers', 'May be named', 'State', '']}
            >
              {founding.map((row) => (
                <FoundingLine key={row.companyId} row={row} now={now} />
              ))}
            </Table>
          )}
        </Part>
      ) : null}
      <Part
        title="Waiting to buy"
        help="They chose a pass while payments were not open and asked to be told. Each person gets one email when real payments start."
        data-testid="plan-wishes"
      >
        {wishes.every(({ asked }) => asked === 0) ? (
          <NoneWaiting>Nobody has asked for a pass yet.</NoneWaiting>
        ) : (
          <Table label="Waiting to buy" columns={['Pass', 'Asked', 'Told']}>
            {wishes.map(({ plan, name, asked, told }) => (
              <tr key={plan}>
                <Cell kind="main">{name}</Cell>
                <Cell>{asked}</Cell>
                <Cell>{told}</Cell>
              </tr>
            ))}
          </Table>
        )}
      </Part>
      <Part title="Bought" help="The newest 100.">
        {rest.length === 0 ? (
          <NoneWaiting>Nothing else was bought yet.</NoneWaiting>
        ) : (
          <Table label="Bought" columns={COLUMNS}>
            {rest.map((row) => (
              <PassLine key={row.pass.id} {...row} now={now} />
            ))}
          </Table>
        )}
      </Part>
    </Stack>
  );
}

const PROBLEM: Record<PaymentProblem['kind'], string> = {
  paid_no_pass: 'Paid, and no pass',
  refund_failed: 'A refund did not go',
  payout_failed: 'A payout did not go',
};

/** "pass:1004" as people here say it: "P-1004". */
const nameOf = (reference: string): string => {
  const [about, id] = reference.split(':');
  if (about === 'pass') return `P-${id}`;
  return about === 'payout' ? `Payout ${id}` : `Session ${id}`;
};

function ProblemLine({ problem }: { problem: PaymentProblem }) {
  const { id, kind, reference, detail, tries, firstSeenAt, lastSeenAt } = problem;
  const canRetry = /^(pass|payout):/.test(reference);
  const isPayout = kind === 'payout_failed';
  return (
    <tr data-testid="payment-problem">
      <Cell kind="main">
        <span>
          <strong>{PROBLEM[kind]}</strong>
          <small>{nameOf(reference)}</small>
        </span>
      </Cell>
      <Cell>
        {detail}
        <br />
        {tries === 1 ? 'Seen once' : `Seen ${tries} times`}, last {formatWhen(lastSeenAt)}
      </Cell>
      <Cell>{formatWhen(firstSeenAt)}</Cell>
      <Cell kind="actions">
        {canRetry ? (
          <DecisionForm
            action={retryPaymentAction}
            values={{ problemId: id }}
            submit={kind === 'paid_no_pass' ? 'Look again' : 'Send it again'}
            about={`for ${nameOf(reference)}`}
          />
        ) : null}
        <DecisionForm
          action={settlePaymentAction}
          values={{ problemId: id }}
          submit="Take it off the list"
          about={nameOf(reference)}
          confirm={{
            open: 'Settle…',
            title: `Settle ${nameOf(reference)}?`,
            text: 'Only after you looked in the payment dashboard. A refund or a payout you say was sent by hand is written in the books as sent, and Rolish will not send it.',
          }}
        >
          <SelectField label="What was done" name="how" defaultValue="" required>
            <option value="" disabled>
              Choose
            </option>
            <option value="sent_by_hand">
              {isPayout ? 'The money was sent by hand' : 'The money was sent back by hand'}
            </option>
            <option value="nothing_owed">
              {isPayout ? 'It stays in their balance' : 'Nothing is owed'}
            </option>
          </SelectField>
        </DecisionForm>
      </Cell>
    </tr>
  );
}

function FoundingLine({ row, now }: { row: FoundingRow; now: Date }) {
  const { due, inTime, waiting } = row.replies;
  const isOver = row.endedAt !== null || row.endsAt <= now;
  return (
    <tr data-testid="founding-company">
      <Cell kind="main">
        <span>
          <strong>{row.companyName}</strong>
          <small>
            Place {row.place}, since {formatWhen(row.acceptedAt)}
          </small>
        </span>
      </Cell>
      <Cell>
        {due === 0 ? 'None due yet' : `${inTime} of ${due} in time`}
        {waiting > 0 ? (
          <>
            <br />
            <Badge tone="amber">{waiting} still waiting</Badge>
          </>
        ) : null}
      </Cell>
      <Cell>{row.mayBeNamed ? 'Yes' : 'No'}</Cell>
      <Cell>
        {isOver ? (
          <Badge tone="neutral">
            Ended {lastDayOf(row)}
            {row.endReason ? `: ${END_REASONS[row.endReason].toLowerCase()}` : ''}
          </Badge>
        ) : (
          <Badge tone="green">Until {lastDayOf(row)}</Badge>
        )}
      </Cell>
      <Cell>
        {isOver ? null : (
          <DecisionForm
            action={endFoundingAction}
            values={{ companyId: row.companyId }}
            submit="End it today"
            about={`for ${row.companyName}`}
            confirm={{
              open: 'End…',
              title: `End the offer for ${row.companyName}?`,
              text: 'It ends today and the place is not given again. What they made stays, nothing is charged, and the team gets an email with the reason.',
              isDestructive: true,
            }}
          >
            <SelectField label="Reason" name="reason" defaultValue="" required>
              <option value="" disabled>
                Choose a reason
              </option>
              {Object.entries(END_REASONS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </SelectField>
          </DecisionForm>
        )}
      </Cell>
    </tr>
  );
}

function PassLine({ pass, choices, now }: { pass: PassRow; choices: RefundChoices; now: Date }) {
  const isWaiting = isWaitingForRefund(pass);
  return (
    <tr data-testid="staff-pass">
      <Cell kind="main">
        <span>
          <strong>
            P-{pass.id}, {planName(pass)}
          </strong>
          <small>
            {pass.companyId === null ? `Person ${pass.userId}` : `Company ${pass.companyId}`}
            {pass.isLive ? '' : ', test payment'}
          </small>
        </span>
      </Cell>
      <Cell>
        {formatRupees(pass.pricePaise)}
        <br />
        {pass.paidAt ? formatWhen(pass.paidAt) : ''}
      </Cell>
      <Cell>
        <State pass={pass} now={now} />
      </Cell>
      <Cell>
        {pass.status === 'active' ? (
          <DecisionForm
            action={answerRefundAction}
            values={{
              passId: pass.id,
              wholePaise: choices.wholePaise,
              sharePaise: choices.sharePaise,
            }}
            submit="Send this answer"
            about={`about pass ${pass.id}`}
            confirm={{
              open: isWaiting ? 'Answer…' : 'Refund…',
              title: `Money back for pass ${pass.id}?`,
              text: 'Money back ends the pass today and cannot be undone. What was made with it stays. The buyer gets an email.',
            }}
          >
            <SelectField label="Answer" name="answer" defaultValue="" required>
              <option value="" disabled>
                Choose an answer
              </option>
              <option value="whole">All of it, {formatRupees(choices.wholePaise)}</option>
              {choices.sharePaise > 0 ? (
                <option value="share">
                  For the {choices.daysLeft} days left, {formatRupees(choices.sharePaise)}
                </option>
              ) : null}
              {isWaiting ? <option value="none">No refund</option> : null}
            </SelectField>
          </DecisionForm>
        ) : null}
      </Cell>
    </tr>
  );
}

function State({ pass, now }: { pass: PassRow; now: Date }) {
  if (pass.status === 'refunded') {
    return <Badge tone="neutral">{formatRupees(pass.refundPaise ?? 0)} refunded</Badge>;
  }
  if (pass.status === 'returned') return <Badge tone="neutral">Paid too late, returned</Badge>;
  return pass.endsAt && pass.endsAt > now ? (
    <Badge tone="green">Until {lastDayOf(pass)}</Badge>
  ) : (
    <Badge tone="neutral">Ended {lastDayOf(pass)}</Badge>
  );
}
