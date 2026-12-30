'use client';

import { Problem, useRun } from '@/components/forms';
import { Button, Dialog } from '@/components/ui';
import type { ActionResult } from '@/app/actions/as-candidate';
import { addsOf, type Audience, type Plan } from '../plans';
import { formatRupees, listOf } from '../words';
import { PassCard } from './PassCard';
import styles from './plans.module.css';

export type WishAction = (plan: unknown) => Promise<ActionResult>;

/** Payments are not open yet: what they chose, that nothing is charged, and a way to hear when. */
export function WishDialog({
  audience,
  plan,
  wish,
  onAsked,
  onClose,
}: {
  audience: Audience;
  plan: Plan;
  wish: WishAction;
  onAsked: () => void;
  onClose: () => void;
}) {
  const { pending, error, run } = useRun();
  return (
    <Dialog
      isOpen
      isLocked={pending}
      onClose={onClose}
      title="Payments open soon"
      size="small"
      actions={
        <>
          <Button
            variant="primary"
            busy={pending}
            onClick={() => run(() => wish(plan.key), onAsked)}
          >
            Tell me when it opens
          </Button>
          <Button variant="ghost" disabled={pending} onClick={onClose}>
            Not now
          </Button>
        </>
      }
    >
      <div className={styles.buying}>
        <PassCard
          tone="on"
          label={plan.name}
          title={formatRupees(plan.pricePaise)}
          foot={<p>Paid once, for {plan.days} days</p>}
        >
          <p>Adds {listOf(addsOf(audience, plan.extras))}</p>
        </PassCard>
        <p>Nothing is charged now. We send you one email when you can buy it.</p>
        <Problem error={error} />
      </div>
    </Dialog>
  );
}
