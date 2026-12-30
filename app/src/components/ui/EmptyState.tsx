import type { ReactNode } from 'react';
import { Art, type ArtName } from './Art';
import { Icon, type IconName } from './Icon';
import styles from './EmptyState.module.css';

export interface EmptyStateProps {
  title: ReactNode;
  /** One or two plain sentences: what is missing and what happens next. */
  children?: ReactNode;
  /** What the thing that is missing is: a file, a message. */
  icon?: IconName;
  /** A drawn picture in place of the icon, for a screen or a card that shows nothing else. */
  art?: ArtName;
  action?: ReactNode;
  /** More breathing room, for a screen that shows nothing else. */
  tall?: boolean;
  headingLevel?: 2 | 3;
}

export function EmptyState({
  title,
  children,
  icon = 'search',
  art,
  action,
  tall,
  headingLevel = 2,
}: EmptyStateProps) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <div className={[styles.empty, tall && styles.tall].filter(Boolean).join(' ')}>
      {art ? (
        <div className={styles.picture}>
          <Art name={art} />
        </div>
      ) : (
        <div className={styles.art} aria-hidden="true">
          <Icon name={icon} />
        </div>
      )}
      <Heading className={styles.title}>{title}</Heading>
      {children ? <p className={styles.text}>{children}</p> : null}
      {action ? <div className={styles.action}>{action}</div> : null}
    </div>
  );
}
