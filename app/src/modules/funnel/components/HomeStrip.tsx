import Link from 'next/link';
import { Icon, ProgressRing } from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import type { FunnelView } from '../index';
import styles from './home-strip.module.css';

/** Under what to do today: this week against the goal, and the next interview when one is booked. */
export function HomeStrip({
  view,
  next,
}: {
  view: FunnelView;
  next: { when: string; company: string; href: string } | null;
}) {
  const sent = view.weeks.at(-1)?.count ?? 0;
  const goal = view.weeklyGoal;
  return (
    <section className={styles.strip} data-edge data-testid="home-funnel" aria-label="This week">
      <div className={styles.part}>
        <ProgressRing
          size={40}
          label="Sent this week"
          value={Math.min(sent, goal)}
          of={goal}
          text={String(sent)}
        />
        <p data-testid="funnel-week">
          <b>
            {sent} of {goal} sent
          </b>
          <span>{sent >= goal ? 'Goal reached this week' : 'This week'}</span>
        </p>
      </div>
      {next ? (
        <div className={styles.part} data-testid="next-interview">
          <span className={styles.icon}>
            <Icon name="calendar" />
          </span>
          <p>
            <b>{next.when}</b>
            <span>
              Next interview, <Link href={next.href}>{shownName(next.company)}</Link>
            </span>
          </p>
        </div>
      ) : null}
      <Link href="/progress" className={styles.link}>
        Weekly goal <Icon name="next" size="sm" />
      </Link>
    </section>
  );
}
