import { Card, Icon, PageHeader, Stack, SuccessMark } from '@/components/ui';
import { indiaDate, writeDay, writeMoment } from '@/lib/india-time';
import type { ActionResult } from '@/app/actions/as-candidate';
import type { PassResult, PassRow } from '../passes';
import { countOf, FEATURES, REFUND_LINE, TAX_LINE } from '../plans';
import { formatRupees, lastDayOf, planName } from '../words';
import { StateBadge } from './PlansView';
import { AskRefund, KeepLooking, PrintButton } from './ReceiptControls';
import styles from './plans.module.css';

/** One purchase: what happened to the money, what it gave, and the way to ask for it back. */
export function ReceiptView({
  pass,
  used,
  result,
  now,
  home,
  paidBy,
  sellerName,
  askRefund,
}: {
  pass: PassRow;
  used: Record<string, number>;
  /** How the buyer comes to be here, when they come from paying. */
  result: PassResult | null;
  now: Date;
  /** /plans or /hiring/plans */
  home: string;
  /** Their own address, or that a colleague paid. */
  paidBy: string;
  sellerName: string;
  askRefund: (passId: unknown) => Promise<ActionResult>;
}) {
  const isPaid = pass.chargeId !== null;
  const isWaiting = pass.status === 'started' && result !== 'cancelled' && result !== 'failed';
  const isRunning = pass.status === 'active' && pass.endsAt !== null && pass.endsAt > now;
  // What was not there to use when it was sold is in the record, and shows once it is there.
  const extras = FEATURES.filter((one) => one.isReady && pass.extras[one.key]).map((feature) => ({
    feature,
    count: pass.extras[feature.key] ?? 0,
  }));
  return (
    <div className={styles.receiptPage}>
      <Stack>
        <PageHeader
          title={isPaid ? 'Receipt' : planName(pass)}
          back={{ href: home, label: 'Plans and passes' }}
          actions={isPaid ? <PrintButton /> : undefined}
        />
        {result === 'paid' && isRunning ? (
          <p className={styles.done} role="status">
            <SuccessMark />
            <span>
              <b>Your pass is on</b>
              It runs until the end of {lastDayOf(pass)}.
            </span>
          </p>
        ) : null}
        {isPaid ? (
          <Card className={styles.receipt} data-testid="receipt">
            <header>
              <div>
                <p>{sellerName}</p>
                <h2>{planName(pass)}</h2>
              </div>
              <StateBadge pass={pass} now={now} />
            </header>
            <p className={styles.amount}>
              <b>{formatRupees(pass.pricePaise)}</b>
              <span>
                {pass.isLive
                  ? 'Paid once. It does not renew.'
                  : 'Test payment. Nobody was charged.'}
              </span>
            </p>
            <dl>
              <Line name="Paid on">
                {pass.paidAt ? `${writeMoment(pass.paidAt)}, India time` : ''}
              </Line>
              <Line name="Paid by">{paidBy}</Line>
              {pass.startsAt && pass.status === 'active' ? (
                <Line name="Runs">
                  {writeDay(indiaDate(pass.startsAt))} to {lastDayOf(pass)}
                </Line>
              ) : null}
              {pass.status === 'refunded' || pass.status === 'returned' ? (
                <Line name="Given back">
                  {formatRupees(pass.refundPaise ?? 0)}. Banks usually take 5 to 7 working days
                </Line>
              ) : null}
              <Line name="Receipt number">P-{pass.id}</Line>
              <Line name="Payment reference">{pass.chargeId}</Line>
              <Line name="Tax">
                {TAX_LINE ?? 'This is a receipt for a payment. It is not a tax invoice'}
              </Line>
            </dl>
            {pass.status === 'active' || pass.status === 'refunded' ? (
              <ul className={styles.gave} aria-label="What it added">
                {extras.map(({ feature, count }) => (
                  <li key={feature.key}>
                    <span>{countOf(feature, count)}</span>
                    <span>{used[feature.key] ?? 0} used</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.quiet}>
                The payment arrived after the purchase was closed, so no pass was started.
              </p>
            )}
          </Card>
        ) : (
          <Card className={styles.waiting} data-testid="not-paid">
            <Icon name={isWaiting ? 'clock' : 'info'} />
            <div>
              <h2>
                {isWaiting ? 'We are waiting to hear about the payment' : 'Nothing was bought'}
              </h2>
              <p>
                {isWaiting
                  ? 'If you paid, this page changes by itself, usually within a minute. You can leave it: we email you when the pass is on. If you did not pay, there is nothing to do.'
                  : 'The payment did not go through. If money did leave your account, we find it by ourselves: the pass starts, or all of it goes back.'}
              </p>
              {isWaiting ? <KeepLooking /> : null}
            </div>
          </Card>
        )}
        {pass.status === 'active' ? (
          <section className={styles.refund}>
            <h2>Want your money back?</h2>
            {pass.refundAnsweredAt ? (
              <p>We answered this by email on {writeDay(indiaDate(pass.refundAnsweredAt))}.</p>
            ) : pass.refundAskedAt ? (
              <p role="status">
                You asked on {writeDay(indiaDate(pass.refundAskedAt))}. A person at Rolish answers
                by email. The pass stays on until then.
              </p>
            ) : (
              <>
                <p>{REFUND_LINE}</p>
                <AskRefund passId={pass.id} ask={askRefund} />
              </>
            )}
          </section>
        ) : null}
      </Stack>
    </div>
  );
}

function Line({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}
