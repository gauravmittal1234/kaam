import Link from 'next/link';
import { ButtonLink, Icon, ProgressRing } from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import type { FunnelView } from '../index';
import { fillOf, funnelPath, outlineOf, type Box } from '../shape';
import { headline, homeHeadline, STEP_LABEL, STEPS, targetFor } from '../targets';
import styles from './glance.module.css';

const BOX: Box = { width: 400, height: 64 };

/**
 * The funnel wherever it is not the page itself: the same drawing on the same scale, small, with the four figures and
 * this week against the goal. With nothing sent the shape stands there empty and says what fills it.
 */
export function FunnelGlance({
  view,
  next = null,
  isWide,
}: {
  view: FunnelView;
  /** The next interview, where nothing else on the page says it. */
  next?: { when: string; company: string; href: string } | null;
  /** Across the page: the drawing and the week beside each other. */
  isWide?: boolean;
}) {
  const { counts, weeklyGoal: goal } = view;
  const target = targetFor(view.roleType, counts);
  const sent = view.weeks.at(-1)?.count ?? 0;
  const isEmpty = counts.applied === 0;
  return (
    <section
      className={styles.glance}
      data-edge
      data-wide={isWide || undefined}
      data-testid="home-funnel"
      aria-labelledby="funnel-title"
    >
      <header>
        <h2 id="funnel-title">Your funnel</h2>
        <ButtonLink href="/progress" size="sm" variant="tonal" className={styles.open}>
          Open<span className="visually-hidden"> your funnel</span>
          <Icon name="next" size="sm" />
        </ButtonLink>
      </header>
      <div className={styles.drawing}>
        <svg
          viewBox={`0 0 ${BOX.width} ${BOX.height}`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {isEmpty ? (
            <path className={styles.outline} d={funnelPath(outlineOf(target), BOX)} />
          ) : (
            <path className={styles.fill} d={funnelPath(fillOf(counts, counts), BOX)} />
          )}
        </svg>
        <ol aria-label="How your applications went, since you started">
          {STEPS.map((step) => (
            <li
              key={step}
              data-testid={`funnel-step-${step}`}
              data-has={counts[step] > 0 || undefined}
            >
              <b>{counts[step].toLocaleString('en-IN')}</b> <span>{STEP_LABEL[step]}</span>
            </li>
          ))}
        </ol>
      </div>
      <div className={styles.week}>
        <ProgressRing
          size={40}
          label="Sent this week"
          value={Math.min(sent, goal)}
          of={goal}
          text={String(sent)}
        />
        <p>
          <b data-testid="funnel-week">
            {sent} of {goal} sent this week
          </b>
          <span data-testid="funnel-headline">
            {isEmpty ? headline(counts, target) : homeHeadline(counts, target, sent, goal)}
          </span>
        </p>
      </div>
      {next ? (
        <Link href={next.href} className={styles.next} data-testid="next-interview">
          <Icon name="calendar" />
          <span>
            <b>{next.when}</b> Next interview, {shownName(next.company)}
          </span>
          <Icon name="next" size="sm" />
        </Link>
      ) : null}
    </section>
  );
}
