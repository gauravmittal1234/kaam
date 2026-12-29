import type { ReactNode } from 'react';
import { ButtonLink, Card } from '@/components/ui';
import { writeDay } from '@/lib/india-time';
import type { Allowance } from '../allowance';
import { countOf } from '../plans';
import styles from './plans.module.css';

/**
 * The moment something is used up: when there is more, and what goes on as before. It is news, not
 * a wall and not an advertisement, so the first thing on it is what still works.
 */
export function LimitNote({
  allowance,
  also,
  children,
}: {
  allowance: Allowance;
  /** One more sentence about what still works on this page. */
  also?: string;
  /** What else can be done from here, today. */
  children?: ReactNode;
}) {
  const { feature, free, passes, freeAgainOn } = allowance;
  const day = Number(freeAgainOn.slice(8));
  const monthName = writeDay(freeAgainOn).split(' ')[2];
  return (
    <Card className={styles.limit} data-testid="limit-note">
      <div className={styles.leaf} aria-hidden="true">
        <span>{monthName}</span>
        <b>{day}</b>
      </div>
      <div className={styles.limitText}>
        <h2>
          {countOf(feature, free.limit).replace(' ', ' more ')} on {day} {monthName}
        </h2>
        <p>
          You have used this month’s {free.limit}
          {passes.length > 0 ? ' and everything in your pass' : ''}. {feature.stays}
          {also ? ` ${also}` : ''}
        </p>
        <div className={styles.limitActions}>
          {children}
          <ButtonLink href={feature.audience === 'hiring' ? '/hiring/plans' : '/plans'} size="sm">
            {passes.length > 0 ? 'See your passes' : 'See what a pass adds'}
          </ButtonLink>
        </div>
      </div>
    </Card>
  );
}

/** Beside the button that uses one: how many are left. Nothing where there is no limit. */
export function LeftLine({ allowance }: { allowance: Allowance }) {
  const { feature, left } = allowance;
  if (left === null || !allowance.isAllowed) return null;
  return (
    <p className={styles.leftLine} data-testid="left-line">
      This uses one. You have {countOf(feature, left)} left.
    </p>
  );
}
