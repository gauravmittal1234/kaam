import type { ReactNode } from 'react';
import { Art, type ArtName } from './Art';
import { Icon, type IconName } from './Icon';
import { SuccessMark } from './Motion';
import styles from './StatusPage.module.css';

export interface StatusPageProps {
  title: string;
  /** One of the drawn pictures. Without one: the icon. */
  art?: ArtName;
  icon?: IconName;
  /** `good` when something the person asked for is done. */
  tone?: 'plain' | 'good';
  /** One useful next step. */
  action?: ReactNode;
  /** One quiet other way, as a link. */
  other?: ReactNode;
  /** One sentence. */
  children: ReactNode;
}

/** A page that says one thing: what happened, and what to do now. */
export function StatusPage({
  title,
  art,
  icon = 'info',
  tone = 'plain',
  action,
  other,
  children,
}: StatusPageProps) {
  return (
    <div className={styles.page}>
      {art ? (
        <div className={styles.art}>
          <Art name={art} size="lg" />
          {tone === 'good' ? <SuccessMark /> : null}
        </div>
      ) : tone === 'good' ? (
        <SuccessMark size="lg" />
      ) : (
        <span className={styles.icon}>
          <Icon name={icon} />
        </span>
      )}
      <h1>{title}</h1>
      <div className={styles.words}>{children}</div>
      {action ? <div className={styles.action}>{action}</div> : null}
      {other ? <div className={styles.other}>{other}</div> : null}
    </div>
  );
}
