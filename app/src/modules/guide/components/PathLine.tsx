import Link from 'next/link';
import { Icon } from '@/components/ui';
import type { GuidePath } from '../types';
import { HidePath } from './GuideControls';
import styles from './path.module.css';

/** The path in one line, while something more pressing has the top of Home. */
export function PathLine({
  path,
  next,
}: {
  path: GuidePath;
  /** Null: what comes next is said above it already. */
  next: { title: string; href: string } | null;
}) {
  return (
    <section
      className={styles.line}
      data-edge
      data-testid="get-started-line"
      aria-label="Get started"
    >
      <svg
        viewBox={`0 0 ${path.steps.length * 10 - 2} 6`}
        width={path.steps.length * 10 - 2}
        height="6"
        aria-hidden="true"
      >
        {path.steps.map((step, index) => (
          <rect
            key={step.id}
            x={index * 10}
            width="8"
            height="6"
            rx="3"
            data-done={step.state === 'done' || undefined}
          />
        ))}
      </svg>
      <p>
        <b>Get started</b>
        <span>
          {path.done} of {path.steps.length} done
        </span>
        {next ? (
          <Link href={next.href}>
            <span className={styles.lineNext}>Next: </span>
            {next.title}
            <Icon name="next" size="sm" />
          </Link>
        ) : null}
      </p>
      <HidePath />
    </section>
  );
}
