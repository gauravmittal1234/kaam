import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon, Stack, type IconName, PageHeader } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { getConfig } from '@/lib/config';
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
import { lastDayOf, ownAiWithPass, planName, testNote } from '../words';
import type { BuyAction } from './BuyDialog';
import type { WishAction } from './WishDialog';
import { Planner } from './Planner';
import { Plans } from './Plans';
import { Questions } from './Questions';
import { TestNote } from './YourPlan';
import choose from './choose.module.css';

const DAY_MS = 24 * 60 * 60_000;
/** A small drawing for each thing that stays free, in the order of ALWAYS_FREE. */
const DRAWN: Record<Audience, IconName[]> = {
  candidate: ['lock', 'search', 'file', 'send', 'calendar', 'people'],
  hiring: ['file', 'chat', 'briefcase', 'people'],
};

/** What each plan gives, side by side, and how much of it somebody would need. */
export function ChoosePlan({
  audience,
  passes,
  mode,
  buy,
  wish,
  wished,
  now,
  back,
  offer,
}: {
  audience: Audience;
  passes: PassRow[];
  mode: PaymentsMode;
  buy: BuyAction;
  /** While payments are not open: ask to be told, and the plans they asked about. */
  wish: WishAction;
  wished: string[];
  now: Date;
  /** From the address: only a page of work is taken. */
  back: unknown;
  /** The founding offer stands before anything that costs money. */
  offer?: ReactNode;
}) {
  const work = workAt(back);
  const note = testNote(mode);
  const running = runningPass(passes, now);
  const features = readyFeatures(audience);
  const [short, long] = plansFor(audience).sort((a, b) => a.days - b.days);
  if (!short || !long) throw new Error('This page draws a short pass and a long one.');
  return (
    <Stack>
      <div className={phone.phone}>
        <PageHeader
          title="Passes"
          back={{
            href: work?.href ?? plansHome(audience),
            label: work ? 'Back' : 'Your plan',
          }}
        />
      </div>
      <div className={running ? undefined : phone.wide}>
        <Link className={`${choose.back} ${phone.wide}`} href={work?.href ?? plansHome(audience)}>
          <Icon name="back" size="sm" />
          {work
            ? 'Back to what you were doing'
            : audience === 'hiring'
              ? 'Your team’s plan'
              : 'Your plan'}
        </Link>
        {running ? (
          <p className={choose.running}>
            The {planName(running)} is on until the end of {lastDayOf(running)}. Another pass is
            added after it.
          </p>
        ) : null}
      </div>
      {note ? <TestNote note={note} /> : null}
      {offer}
      <Plans
        audience={audience}
        plans={[short, long]}
        features={features}
        passNote={ownAiWithPass(audience, getConfig().ownAiPitchesCount)}
        isOnSale={mode !== 'off'}
        isTest={note !== null}
        taxLine={TAX_LINE}
        refundLine={REFUND_LINE}
        buy={buy}
        wish={wish}
        wished={wished}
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
      <Planner audience={audience} features={features} />
      <section className={choose.always} aria-labelledby="always-free">
        <h2 id="always-free">What stays free</h2>
        <ul data-count={ALWAYS_FREE[audience].length}>
          {ALWAYS_FREE[audience].map(({ title, text }, index) => (
            <li key={title}>
              <Icon name={DRAWN[audience][index] ?? 'check'} />
              <div>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <Questions audience={audience} />
    </Stack>
  );
}
