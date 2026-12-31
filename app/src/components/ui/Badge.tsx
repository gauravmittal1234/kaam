import type { ReactNode } from 'react';
import styles from './Badge.module.css';

export type BadgeTone = 'neutral' | 'green' | 'amber' | 'red' | 'indigo' | 'deep';

/** A small label. The words must carry the meaning; colour only supports them. */
export function Badge({ tone = 'neutral', children }: { tone?: BadgeTone; children: ReactNode }) {
  return (
    <span
      data-badge={tone}
      className={[styles.chip, tone !== 'neutral' && styles[tone]].filter(Boolean).join(' ')}
    >
      {children}
    </span>
  );
}
