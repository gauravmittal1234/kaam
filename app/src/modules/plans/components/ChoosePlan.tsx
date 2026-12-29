import type { ReactNode } from 'react';
import { Icon, PageHeader, Stack } from '@/components/ui';
import type { PaymentsMode } from '@/lib/payments-mode';
import { isRunning, runningPass } from '../page';
import type { PassRow } from '../passes';
import {
  ALWAYS_FREE,
  plansFor,
  plansHome,
  readyFeatures,
  REFUND_LINE,
  TAX_LINE,
  workAt,
  type Audience,
} from '../plans';
import { lastDayOf, planName, testNote } from '../words';
import { Planner, type BuyAction } from './Planner';
import { Questions } from './Questions';
import choose from './choose.module.css';
import styles from './plans.module.css';

const DAY_MS = 24 * 60 * 60_000;

/** What each plan gives, side by side, and how much of it somebody would need. */
export function ChoosePlan({
  audience,
  passes,
  mode,
  buy,
  now,
  back,
  offer,
}: {
  audience: Audience;
  passes: PassRow[];
  mode: PaymentsMode;
  buy: BuyAction;
  now: Date;
  /** From the address: only a page of work is taken. */
  back: unknown;
  /** The founding offer stands before anything that costs money. */
  offer?: ReactNode;
}) {
  const work = workAt(back);
  const note = testNote(mode);
  const running = runningPass(passes, now);
  return (
    <Stack>
      <PageHeader
        title={audience === 'hiring' ? 'Choose a plan for your team' : 'Choose a plan'}
        subtitle={
          running
            ? `The ${planName(running)} is on until the end of ${lastDayOf(running)}. Another pass is added after it.`
            : undefined
        }
        back={
          work
            ? { href: work.href, label: 'Back to what you were doing' }
            : {
                href: plansHome(audience),
                label: audience === 'hiring' ? 'Your team’s plan' : 'Your plan',
              }
        }
      />
      {note ? (
        <p className={styles.test} role="note">
          <Icon name="info" size="sm" />
          {note}
        </p>
      ) : null}
      {offer}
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
        latestEnd={running?.endsAt ?? null}
        boughtToday={passes
          .filter(
            (pass) =>
              pass.kind === 'bought' &&
              isRunning(pass, now) &&
              pass.paidAt !== null &&
              now.getTime() - pass.paidAt.getTime() < DAY_MS,
          )
          .map((pass) => pass.plan)}
        back={work?.href ?? null}
      />
      <section className={choose.always} aria-labelledby="always-free">
        <h2 id="always-free">Never paid for</h2>
        <ul>
          {ALWAYS_FREE[audience].map(({ title, text }) => (
            <li key={title}>
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ul>
      </section>
      <Questions audience={audience} />
    </Stack>
  );
}
