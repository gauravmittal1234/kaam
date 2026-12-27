import { ButtonLink, Card, CardHeader } from '@/components/ui';
import type { NextStep } from '@/modules/next-steps';
import type { FunnelView } from '../index';
import { headline, targetFor } from '../targets';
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
  const isEmpty = counts.applied === 0;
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
      <div className={styles.body}>
        <p className={styles.headline} data-testid="funnel-headline">
          {headline(counts, target)}
        </p>
        <Funnel
          counts={counts}
          target={target}
          actions={isEmpty ? null : stepActions(waiting, counts, { canPrepare })}
        />
        {isEmpty ? (
          <ButtonLink href="/matches" className={styles.first}>
            See jobs that fit you
          </ButtonLink>
        ) : null}
        <FunnelKey target={target} />
      </div>
      {isEmpty ? null : <WeekLine sent={view.weeks.at(-1)?.count ?? 0} goal={view.weeklyGoal} />}
    </Card>
  );
}
