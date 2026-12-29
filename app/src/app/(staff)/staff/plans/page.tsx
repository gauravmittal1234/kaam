import { Badge, PageHeader, SelectField, Stack } from '@/components/ui';
import { requireStaff } from '@/lib/auth/staff-request';
import {
  formatRupees,
  isWaitingForRefund,
  lastDayOf,
  listPassesForStaff,
  planName,
  refundChoices,
  type PassRow,
  type RefundChoices,
} from '@/modules/plans';
import { answerRefundAction } from '../../actions';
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
  const waiting = passes.filter(({ pass }) => isWaitingForRefund(pass));
  const rest = passes.filter(({ pass }) => !isWaitingForRefund(pass));
  return (
    <Stack>
      <PageHeader
        title="Passes"
        subtitle="The rule people were shown: all of it within 7 days if nothing was used. After that, you decide."
      />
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
