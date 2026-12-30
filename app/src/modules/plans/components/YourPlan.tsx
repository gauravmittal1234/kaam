import Link from 'next/link';
import type { ReactNode } from 'react';
import { Badge, ButtonLink, Card, Icon, PageHeader, Stack, Popover } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { indiaDate, writeDay, writeMoment } from '@/lib/india-time';
import type { PaymentsMode } from '@/lib/payments-mode';
import type { PlanPage } from '../page';
import type { PassRow } from '../passes';
import { choosePath, featureOf, plansHome, REMIND_DAYS_BEFORE, type Audience } from '../plans';
import { formatRupees, lastDayOf, planName, testNote } from '../words';
import { Days, PassCard } from './PassCard';
import { Usage } from './Usage';
import styles from './your-plan.module.css';

const DAY_MS = 24 * 60 * 60_000;

/** What somebody has, what they used and made with it, and what they paid. */
export function YourPlan({
  audience,
  page,
  mode,
  now,
  offer,
}: {
  audience: Audience;
  page: PlanPage;
  mode: PaymentsMode;
  now: Date;
  /** The founding offer, for a team. */
  offer?: ReactNode;
}) {
  const { allowances, passes, running, open, made } = page;
  const isTeam = audience === 'hiring';
  const note = testNote(mode);
  const isLimited = allowances.some((one) => one.left !== null);
  const paid = passes.filter((pass) => pass.kind === 'bought');
  const ended = running
    ? null
    : (passes.find((pass) => pass.status === 'active' && pass.endsAt !== null) ?? null);
  const kept = allowances.filter((one) => one.left === null).map((one) => one.feature.many);
  return (
    <Stack>
      <PageHeader title={isTeam ? 'Your team’s plan' : 'Your plan'} />
      {note ? <TestNote note={note} /> : null}
      <News audience={audience} open={open} paid={paid} running={running} now={now} />

      <div className={styles.hero} data-testid="plan-now">
        <div className={styles.now}>
          {running?.startsAt && running.endsAt ? (
            <PassCard
              tone="on"
              label={isTeam ? 'Your team has' : 'You have'}
              title={planName(running)}
              foot={<Days startsAt={running.startsAt} endsAt={running.endsAt} now={now} />}
            >
              <p>
                On until the end of {lastDayOf(running)}. Then it ends by itself and nothing is
                charged.
              </p>
            </PassCard>
          ) : (
            <PassCard
              tone="free"
              label={isTeam ? 'Your team has' : 'You have'}
              title="Free"
              foot={
                ended ? (
                  <p>
                    Your {planName(ended)} ended on {lastDayOf(ended)}. What you made with it is
                    yours.
                  </p>
                ) : undefined
              }
            >
              <p className={kept.length > 0 ? undefined : phone.wide}>
                {kept.length > 0
                  ? `You were here before passes were, so ${kept.join(' and ')} have no limit.`
                  : 'It has no end date, and starts again each month.'}
              </p>
            </PassCard>
          )}
          {isLimited ? (
            <ButtonLink href={choosePath(audience)} variant="primary">
              <span>
                See <span className={phone.wide}>what a pass adds</span>
                <span className={phone.phone}>passes</span>
              </span>
            </ButtonLink>
          ) : null}
        </div>
        <Card className={styles.month}>
          <h2>What is left</h2>
          <Usage allowances={allowances} />
        </Card>
      </div>

      {offer}

      <div className={styles.record}>
        <section
          className={`${styles.made} ${made.length > 0 ? '' : phone.wide}`}
          aria-labelledby="plan-made"
        >
          <h2 id="plan-made">Made this month</h2>
          {made.length > 0 ? (
            <div className={styles.madeLists} data-count={made.length}>
              {made.map(({ key, items }) => {
                const used = allowances.find((one) => one.feature.key === key)?.usedThisMonth ?? 0;
                return (
                  <div key={key}>
                    <h3>
                      {featureOf(key).label} <span>{used}</span>
                    </h3>
                    <ul>
                      {items.map(({ title, note: about, href }, index) => (
                        <li key={index}>
                          {href ? <Link href={href}>{title}</Link> : <b>{title}</b>}
                          <p>{about}</p>
                        </li>
                      ))}
                      {used > items.length ? (
                        <li>
                          <p>
                            {items.length > 0 ? `And ${used - items.length} more` : 'Deleted since'}
                          </p>
                        </li>
                      ) : null}
                    </ul>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className={styles.none}>
              {isTeam
                ? 'Nothing yet. Roles you post, people you invite and scorecards you start are listed here.'
                : 'Nothing yet. Pitches, preparations, practice answers and LinkedIn rewrites are listed here as you make them.'}{' '}
              <Link href={isTeam ? '/hiring/roles/new' : '/matches'}>
                {isTeam ? 'Post a role' : 'Find a job to pitch'}
              </Link>
            </p>
          )}
        </section>

        <section
          className={`${styles.receipts} ${paid.length > 0 ? '' : phone.wide}`}
          aria-labelledby="plan-receipts"
        >
          <h2 id="plan-receipts">Receipts</h2>
          {paid.length > 0 ? (
            <ul>
              {paid.map((pass) => (
                <li key={pass.id} data-testid="receipt-row">
                  <span className={styles.date}>
                    {pass.paidAt ? writeDay(indiaDate(pass.paidAt)) : ''}
                  </span>
                  <div>
                    <Link href={`${plansHome(audience)}/passes/${pass.id}`}>{planName(pass)}</Link>
                    <p>{spanOf(pass)}</p>
                  </div>
                  <StateBadge pass={pass} now={now} />
                  <b>{formatRupees(pass.pricePaise)}</b>
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.none}>
              {isTeam ? 'Your team has' : 'You have'} paid nothing. A receipt for each payment is
              kept here, to open, print and ask for a refund.
            </p>
          )}
        </section>
      </div>
    </Stack>
  );
}

/** Said wherever a pass is shown while no money moves. A phone has the rest behind the (i). */
export function TestNote({ note }: { note: string }) {
  return (
    <div className={styles.test} role="note">
      <Icon name="info" size="sm" />
      <p className={phone.wide}>{note}</p>
      <p className={phone.phone}>Test only. Nobody is charged.</p>
      <span className={phone.phone}>
        <Popover isIconOnly isAtEnd label="About the test">
          {note}
        </Popover>
      </span>
    </div>
  );
}

/** At most what waits for somebody: a payment not seen, a refund, a pass about to end. */
function News({
  audience,
  open,
  paid,
  running,
  now,
}: {
  audience: Audience;
  open: PassRow | null;
  paid: PassRow[];
  running: PassRow | null;
  now: Date;
}) {
  const asked = paid.find((pass) => pass.refundAskedAt && !pass.refundAnsweredAt);
  const isEnding =
    running?.kind === 'bought' &&
    running.endsAt !== null &&
    running.endsAt.getTime() - now.getTime() <= REMIND_DAYS_BEFORE * DAY_MS;
  const page = (pass: PassRow) => `${plansHome(audience)}/passes/${pass.id}`;
  return (
    <>
      {open ? (
        <Line icon="clock" href={page(open)} action="Open it" testId="open-purchase">
          <b>We have not seen a payment for the {planName(open)} yet.</b> You went to pay on{' '}
          {writeMoment(open.paymentStartedAt)}. If you paid, it starts by itself and we email you.
          If you did not, there is nothing to do.
        </Line>
      ) : null}
      {asked?.refundAskedAt ? (
        <Line icon="chat" href={page(asked)} action="Open it" testId="refund-waiting">
          <b>A person is reading your request for a refund.</b> You asked on{' '}
          {writeDay(indiaDate(asked.refundAskedAt))}. The pass stays on until you have an answer.
        </Line>
      ) : null}
      {isEnding && running ? (
        <Line
          icon="calendar"
          href={choosePath(audience)}
          action="See the passes"
          testId="pass-ending"
        >
          <b>
            Your {planName(running)} ends on {lastDayOf(running)}.
          </b>{' '}
          If you do nothing, nothing is charged, what you made stays, and the free plan goes on.
        </Line>
      ) : null}
    </>
  );
}

function Line({
  icon,
  href,
  action,
  testId,
  children,
}: {
  icon: 'clock' | 'chat' | 'calendar';
  href: string;
  action: string;
  testId: string;
  children: ReactNode;
}) {
  return (
    <div className={styles.news} data-testid={testId}>
      <Icon name={icon} />
      <p>{children}</p>
      <ButtonLink href={href} size="sm">
        {action}
      </ButtonLink>
    </div>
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
  if (pass.refundAskedAt && !pass.refundAnsweredAt) return <Badge tone="amber">Refund asked</Badge>;
  return pass.endsAt && pass.endsAt > now ? (
    <Badge tone="green">On</Badge>
  ) : (
    <Badge tone="neutral">Ended</Badge>
  );
}
