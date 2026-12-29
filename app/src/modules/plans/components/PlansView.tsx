import Link from 'next/link';
import { Badge, Card, Icon, PageHeader, Stack } from '@/components/ui';
import type { PaymentsMode } from '@/lib/payments-mode';
import type { ActionResult } from '@/app/actions/as-candidate';
import type { Allowance } from '../allowance';
import type { Buying, PassRow } from '../passes';
import {
  ALWAYS_FREE,
  plansFor,
  readyFeatures,
  REFUND_LINE,
  TAX_LINE,
  type Audience,
} from '../plans';
import { formatRupees, lastDayOf, planName, testNote } from '../words';
import { Meters } from './Meters';
import { Planner } from './Planner';
import styles from './plans.module.css';

export type BuyAction = (input: unknown) => Promise<ActionResult<Buying & { path: string }>>;

/** What is free, what they have now, what a pass adds, and how much of it they would need. */
export function PlansView({
  audience,
  allowances,
  passes,
  mode,
  buy,
  now,
}: {
  audience: Audience;
  allowances: Allowance[];
  passes: PassRow[];
  mode: PaymentsMode;
  buy: BuyAction;
  now: Date;
}) {
  const isTeam = audience === 'hiring';
  const note = testNote(mode);
  const running = passes.filter(
    (pass) => pass.status === 'active' && pass.endsAt && pass.endsAt > now,
  );
  const isKept = allowances.some((one) => one.left === null);
  const latestEnd = running.reduce<Date | null>(
    (latest, pass) => (pass.endsAt && (!latest || pass.endsAt > latest) ? pass.endsAt : latest),
    null,
  );
  return (
    <Stack>
      <PageHeader
        title="Plans and passes"
        subtitle={
          isTeam
            ? 'Hiring on Rolish is free for most teams. A pass adds more new roles.'
            : 'Most of Rolish is free. A pass adds more of the two things that cost us money each time.'
        }
      />
      {note ? (
        <p className={styles.test} role="note">
          <Icon name="info" size="sm" />
          {note}
        </p>
      ) : null}

      <Card className={styles.now} data-testid="plan-now">
        <header>
          <h2>{isTeam ? 'What your team has now' : 'What you have now'}</h2>
          {isKept ? (
            <p>
              {isTeam ? 'Your company was' : 'You were'} here before passes were, so nothing you had
              is limited now. There is nothing to buy.
            </p>
          ) : running.length > 0 ? (
            <p>
              {running.length === 1 && running[0]
                ? planName(running[0])
                : `${running.length} passes`}
              , on until the end of {lastDayOf({ endsAt: latestEnd })}
            </p>
          ) : (
            <p>Free. It has no end date.</p>
          )}
        </header>
        <Meters allowances={allowances} />
      </Card>

      {isKept ? null : (
        <Planner
          audience={audience}
          plans={plansFor(audience)}
          features={readyFeatures(audience)}
          isOnSale={mode !== 'off'}
          isTest={note !== null}
          taxLine={TAX_LINE}
          refundLine={REFUND_LINE}
          buy={buy}
          now={now}
          latestEnd={latestEnd}
        />
      )}

      <Card className={styles.free}>
        <h2>Free, with a pass or without</h2>
        <ul>
          {ALWAYS_FREE[audience].map(({ title, text }) => (
            <li key={title}>
              <Icon name="check" size="sm" />
              <div>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            </li>
          ))}
        </ul>
        <dl className={styles.stays}>
          {allowances.map(({ feature }) => (
            <div key={feature.key}>
              <dt>When your {feature.many} are used up</dt>
              <dd>{feature.stays}</dd>
            </div>
          ))}
        </dl>
      </Card>

      {passes.length > 0 ? (
        <Card className={styles.bought}>
          <h2>Receipts</h2>
          <ul>
            {passes.map((pass) => (
              <li key={pass.id}>
                <div>
                  <Link href={`${isTeam ? '/hiring' : ''}/plans/passes/${pass.id}`}>
                    {planName(pass)}
                  </Link>
                  <p>{spanOf(pass)}</p>
                </div>
                <StateBadge pass={pass} now={now} />
                <b>{formatRupees(pass.pricePaise)}</b>
                <Icon name="next" size="sm" />
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </Stack>
  );
}

const spanOf = (pass: PassRow): string =>
  pass.status === 'returned'
    ? 'The payment came too late and went back'
    : pass.status === 'refunded'
      ? `${formatRupees(pass.refundPaise ?? 0)} given back`
      : `Until the end of ${lastDayOf(pass)}`;

export function StateBadge({ pass, now }: { pass: PassRow; now: Date }) {
  if (pass.status === 'refunded') return <Badge tone="neutral">Refunded</Badge>;
  if (pass.status === 'returned') return <Badge tone="neutral">Returned</Badge>;
  if (pass.status !== 'active') return <Badge tone="amber">Not paid</Badge>;
  return pass.endsAt && pass.endsAt > now ? (
    <Badge tone="green">On</Badge>
  ) : (
    <Badge tone="neutral">Ended</Badge>
  );
}
