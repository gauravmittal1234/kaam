import Link from 'next/link';
import type { ReactNode } from 'react';
import { PageDeck, ProgressRing, type DeckPlace } from '@/components/ui';
import styles from './applications-head.module.css';

const PLACES = [
  { value: 'list', href: '/tracker', label: 'List', icon: 'list' },
  { value: 'board', href: '/tracker?view=board', label: 'Board', icon: 'board' },
  { value: 'funnel', href: '/progress', label: 'Funnel', icon: 'funnel' },
  { value: 'dates', href: '/offers', label: 'Interviews and offers', icon: 'calendar' },
] as const satisfies readonly DeckPlace[];

const TITLE = {
  list: 'Applications',
  board: 'Applications',
  funnel: 'Your funnel',
  dates: 'Interviews and offers',
} as const;

/** The head of Applications: the same things as a list, as a board, as a funnel and by their dates. */
export function ApplicationsHead({
  current,
  aside,
  actions,
}: {
  current: (typeof PLACES)[number]['value'];
  aside?: ReactNode;
  actions?: ReactNode;
}) {
  const title = TITLE[current];
  return (
    <PageDeck
      title={title}
      label="Applications"
      places={PLACES}
      current={current}
      back={title === 'Applications' ? undefined : { href: '/tracker', label: 'Applications' }}
      aside={aside}
      actions={actions}
    />
  );
}

/** This week against the goal, wherever the funnel itself is not: a press opens it. */
export function WeekGoal({ sent, goal }: { sent: number; goal: number }) {
  return (
    <Link href="/progress" className={styles.goal} data-testid="week-goal">
      <ProgressRing
        size={40}
        label="Sent this week"
        value={Math.min(sent, goal)}
        of={goal}
        text={String(sent)}
      />
      <span>
        <b>
          {sent} of {goal}
        </b>{' '}
        this week
      </span>
    </Link>
  );
}
