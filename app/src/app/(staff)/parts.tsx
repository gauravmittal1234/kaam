import type { ReactNode } from 'react';
import { Badge } from '@/components/ui';
import { formatClock } from './format';
import styles from './staff.module.css';

/** A time limit still running: how long is left, or that it has passed. */
export function Clock({ label, dueAt, now }: { label: string; dueAt: Date; now: Date }) {
  const { text, isLate } = formatClock(dueAt, now);
  const isSoon = dueAt.getTime() - now.getTime() < 3 * 3_600_000;
  return (
    <Badge tone={isLate ? 'red' : isSoon ? 'amber' : 'neutral'}>
      {label}: {text}
    </Badge>
  );
}

/** Words somebody else wrote. React escapes them; they are never shown as markup or links. */
export function Quote({ children }: { children: string }) {
  return <blockquote className={styles.quote}>{children}</blockquote>;
}

export function Facts({ children }: { children: ReactNode }) {
  return <div className={styles.facts}>{children}</div>;
}
