'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Problem, useRun } from '@/components/forms';
import { leaveFor } from '@/components/forms/leave-for';
import { Button, Dialog, Icon } from '@/components/ui';
import type { ActionResult } from '@/app/actions/as-candidate';
import { indiaDate, writeDay } from '@/lib/india-time';
import type { Buying } from '../passes';
import { addsOf, type Audience, type Plan } from '../plans';
import { formatRupees, listOf } from '../words';
import { PassCard } from './PassCard';
import styles from './plans.module.css';

export type BuyAction = (input: unknown) => Promise<ActionResult<Buying & { path: string }>>;

const DAY_MS = 24 * 60 * 60_000;

export interface BuyingProps {
  audience: Audience;
  isTest: boolean;
  taxLine: string | null;
  refundLine: string;
  buy: BuyAction;
  now: Date;
  /** When the pass they have now ends: another one follows it. */
  latestEnd: Date | null;
  /** Passes bought in the last day, by their key: a second one may be a mistake. */
  boughtToday: string[];
  /** Where they were working, for the way back. */
  back: string | null;
}

/** The last look before paying: what, for how long, for how much, and how to get it back. */
export function BuyDialog({
  audience,
  plan,
  isTest,
  taxLine,
  refundLine,
  buy,
  now,
  latestEnd,
  boughtToday,
  back,
  onClose,
}: BuyingProps & { plan: Plan; onClose: () => void }) {
  const router = useRouter();
  const { pending, error, run } = useRun();
  const [isLeaving, setLeaving] = useState(false);
  const isStacked = latestEnd !== null && latestEnd > now;
  // It runs to the end of its last day, as the server counts it.
  const lastDay = writeDay(
    indiaDate(
      new Date(
        isStacked
          ? latestEnd.getTime() - 1 + plan.days * DAY_MS
          : now.getTime() + plan.days * DAY_MS,
      ),
    ),
  );
  const pay = () =>
    run(
      () => buy({ plan: plan.key, pricePaise: plan.pricePaise, back }),
      ({ checkout, path }) => {
        if (!checkout) return router.push(`${path}?payment=paid`);
        setLeaving(true);
        leaveFor(checkout);
      },
    );
  return (
    <Dialog
      isOpen
      isLocked={pending || isLeaving}
      onClose={onClose}
      title="Check it before you pay"
      size="small"
      actions={
        <>
          <Button variant="primary" busy={pending || isLeaving} onClick={pay}>
            Pay {formatRupees(plan.pricePaise)}
            {isTest ? ' (test)' : ''}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Not now
          </Button>
        </>
      }
    >
      <div className={styles.buying}>
        {boughtToday.includes(plan.key) ? (
          <p className={styles.twice} role="note">
            <Icon name="info" size="sm" />A {plan.name} was bought in the last 24 hours. This is a
            second one, and is paid for as well.
          </p>
        ) : null}
        <PassCard
          tone="on"
          label={plan.name}
          title={formatRupees(plan.pricePaise)}
          foot={
            <p>
              {isStacked
                ? `${plan.days} days after the pass you have: until the end of ${lastDay}`
                : `From now until the end of ${lastDay}`}
            </p>
          }
        >
          <p>{listOf(addsOf(audience, plan.extras))} more, from today</p>
        </PassCard>
        <ul>
          <li>
            Paid once{taxLine ? `. ${taxLine}` : ', and that is the whole amount'}. It never renews.
          </li>
          <li>You pay on Razorpay’s page. We never see your card or UPI details.</li>
          <li>{refundLine}</li>
        </ul>
        <Problem error={error} />
      </div>
    </Dialog>
  );
}
