import type { HTMLAttributes, ReactNode } from 'react';
import styles from './Card.module.css';

const join = (...names: (string | undefined)[]) => names.filter(Boolean).join(' ');

export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div data-card {...rest} className={join(styles.card, className)} />;
}

export interface CardHeaderProps {
  title: ReactNode;
  /** 1 for the page's main card, 2 (default) for the rest. */
  level?: 1 | 2;
  subtitle?: ReactNode;
  /** Buttons shown at the right. */
  actions?: ReactNode;
}

export function CardHeader({ title, level = 2, subtitle, actions }: CardHeaderProps) {
  const Heading = level === 1 ? 'h1' : 'h2';
  return (
    <div data-card-header className={styles.header}>
      <div className={styles.titles}>
        <Heading>{title}</Heading>
        {subtitle ? <div className={styles.sub}>{subtitle}</div> : null}
      </div>
      {actions ? <div className={styles.actions}>{actions}</div> : null}
    </div>
  );
}

export function CardBody({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div {...rest} className={join(styles.body, className)} />;
}

export function CardSection({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div {...rest} className={join(styles.section, className)} />;
}
