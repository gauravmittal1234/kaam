import type { ReactNode } from 'react';
import styles from './EmptyState.module.css';

export interface EmptyStateProps {
  title: string;
  /** One or two plain sentences: what is missing and what happens next. */
  children?: ReactNode;
  /** An SVG icon; defaults to a simple outline. */
  icon?: ReactNode;
  action?: ReactNode;
  /** More breathing room, for a screen that shows nothing else. */
  tall?: boolean;
  headingLevel?: 2 | 3;
}

const defaultIcon = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="8" />
    <path d="M12 8v4M12 16h.01" />
  </svg>
);

export function EmptyState({
  title,
  children,
  icon = defaultIcon,
  action,
  tall,
  headingLevel = 2,
}: EmptyStateProps) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <div className={[styles.empty, tall && styles.tall].filter(Boolean).join(' ')}>
      <div className={styles.art} aria-hidden="true">
        {icon}
      </div>
      <Heading className={styles.title}>{title}</Heading>
      {children ? <p className={styles.text}>{children}</p> : null}
      {action ? <div className={styles.action}>{action}</div> : null}
    </div>
  );
}
