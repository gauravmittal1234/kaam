import Link from 'next/link';
import { ButtonLink, Card, CardHeader } from '@/components/ui';
import type { NextStep } from '@/modules/next-steps';
import type { FunnelView } from '../index';
import { headline, homeHeadline, STEP_LABEL, STEPS, targetFor } from '../targets';
import { stepActions } from '../words';
import { Funnel } from './Funnel';
import styles from './funnel.module.css';
import { FunnelKey, WeekLine } from './parts';

/** The funnel on Home. */
export function FunnelCard({
  view,
  waiting,
  canPrepare,
}: {
  view: FunnelView;
  waiting: NextStep[];
  canPrepare: boolean;
}) {
  const { counts } = view;
  const target = targetFor(view.roleType, counts);
  // Nothing sent yet: a line, not a drawing of zeros.
  if (counts.applied === 0) {
    return (
      <Card data-testid="home-funnel" className={styles.strip}>
        <div>
          <p className={styles.stripTitle} data-testid="funnel-headline">
            {headline(counts, target)}
          </p>
          <ol className={styles.stripSteps} aria-label="The steps to an offer">
            {STEPS.map((step) => (
              <li key={step}>{STEP_LABEL[step]}</li>
            ))}
          </ol>
        </div>
        <Link href="/progress">See your plan</Link>
      </Card>
    );
  }
  const sent = view.weeks.at(-1)?.count ?? 0;
  return (
    <Card data-testid="home-funnel">
      <CardHeader
        title="Your funnel"
        actions={
          <ButtonLink href="/progress" variant="ghost" size="sm">
            See your plan
          </ButtonLink>
        }
      />
      {/* What they can do this week comes first; the long way after it. */}
      <WeekLine sent={sent} goal={view.weeklyGoal} />
      <div className={styles.body}>
        <p className={styles.headline} data-testid="funnel-headline">
          {homeHeadline(counts, target, sent, view.weeklyGoal)}
        </p>
        <Funnel
          counts={counts}
          target={target}
          isBrief
          actions={stepActions(waiting, counts, { canPrepare })}
        />
        <FunnelKey target={target} />
      </div>
    </Card>
  );
}
