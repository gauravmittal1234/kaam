import type { ReactNode } from 'react';
import styles from './pass-card.module.css';

const DAY_MS = 24 * 60 * 60_000;
/** More days than this are drawn as weeks, or the marks run into each other. */
const MOST_MARKS = 92;

/** The pass itself, drawn from the two shapes of the logo. The one bold thing on its page. */
export function PassCard({
  tone,
  label,
  title,
  level = 2,
  children,
  foot,
  mark,
}: {
  /** free: nothing bought. on: running. done: over, or on its way back. */
  tone: 'free' | 'on' | 'done';
  label: string;
  title: string;
  level?: 1 | 2;
  children?: ReactNode;
  foot?: ReactNode;
  mark?: ReactNode;
}) {
  const Heading = level === 1 ? 'h1' : 'h2';
  return (
    <section className={styles.card} data-tone={tone} data-testid="pass-card">
      <div className={styles.top}>
        <p className={styles.label}>{label}</p>
        {mark}
      </div>
      <div className={styles.words}>
        <Heading>{title}</Heading>
        {children}
      </div>
      {foot ? <div className={styles.foot}>{foot}</div> : null}
    </section>
  );
}

/** A mark for each day: gone, then left. */
export function Days({ startsAt, endsAt, now }: { startsAt: Date; endsAt: Date; now: Date }) {
  const all = Math.max(1, Math.round((endsAt.getTime() - startsAt.getTime()) / DAY_MS));
  const left = Math.min(all, Math.max(0, Math.ceil((endsAt.getTime() - now.getTime()) / DAY_MS)));
  const each = all > MOST_MARKS ? 7 : 1;
  const count = Math.ceil(all / each);
  const gone = Math.floor((all - left) / each);
  return (
    <figure className={styles.days}>
      <svg viewBox={`0 0 ${count * 4 - 1.5} 16`} preserveAspectRatio="none" aria-hidden="true">
        {Array.from({ length: count }, (_, index) => (
          <rect
            key={index}
            x={index * 4}
            width="2.5"
            height="16"
            rx="1"
            data-gone={index < gone ? '' : undefined}
          />
        ))}
      </svg>
      <figcaption>
        <b>{left === 1 ? 'Last day' : `${left} days left`}</b>
        <span>of {all}</span>
      </figcaption>
    </figure>
  );
}
