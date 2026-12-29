import Link from 'next/link';
import { Icon, ProgressRing } from '@/components/ui';
import type { FunnelView } from '../index';
import { currentStep, headline, homeHeadline, STEP_LABEL, STEPS, targetFor } from '../targets';
import styles from './strip.module.css';

/** The funnel beside the applications: one line of it, and the way to the plan. */
export function FunnelCard({ view }: { view: FunnelView }) {
  const { counts, weeklyGoal } = view;
  const target = targetFor(view.roleType, counts);
  const isEmpty = counts.applied === 0;
  const sent = view.weeks.at(-1)?.count ?? 0;
  const now = currentStep(counts);
  return (
    <section className={styles.strip} data-testid="home-funnel" aria-labelledby="funnel-title">
      <ProgressRing
        label="Sent this week"
        value={Math.min(sent, weeklyGoal)}
        of={weeklyGoal}
        text={String(sent)}
      />
      <div className={styles.words}>
        <h2 id="funnel-title" data-testid="funnel-headline">
          {isEmpty ? headline(counts, target) : homeHeadline(counts, target, sent, weeklyGoal)}
        </h2>
        <p data-testid="funnel-week">
          This week: {sent} of {weeklyGoal} sent
        </p>
      </div>
      <div className={styles.all}>
        <p>From your pitches</p>
        <ol className={styles.steps} aria-label="How your pitches went, since you started">
          {STEPS.map((step) => (
            <li
              key={step}
              data-testid={`funnel-step-${step}`}
              data-has={counts[step] > 0 || undefined}
              data-now={(!isEmpty && step === now) || undefined}
            >
              <b>{counts[step].toLocaleString('en-IN')}</b> <span>{STEP_LABEL[step]}</span>
            </li>
          ))}
        </ol>
      </div>
      <Link href="/progress" className={styles.link}>
        See your plan <Icon name="next" size="sm" />
      </Link>
    </section>
  );
}
