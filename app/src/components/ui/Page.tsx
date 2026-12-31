import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon } from './Icon';
import styles from './Page.module.css';

const join = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');

export interface PageHeaderProps {
  title: string;
  /** One line, only when the title does not already say it. */
  subtitle?: ReactNode;
  /** At most one solid button. On a phone a single icon or a `Tucked` stands in the top bar. */
  actions?: ReactNode;
  back?: { href: string; label: string };
  /**
   * The title names one thing, such as a role, and the line under it says facts about it. A phone
   * then shows both in the page. Any other title stands in the top bar there, without its line.
   */
  isRecord?: boolean;
  /** The top bar already says it: with room it is only heard, and the page starts with its content. */
  isInMenu?: boolean;
}

/** The title of a page. It sits on the ground, not in a card. */
export function PageHeader({
  title,
  subtitle,
  actions,
  back,
  isRecord,
  isInMenu,
}: PageHeaderProps) {
  return (
    <header
      className={styles.head}
      data-bar={isRecord ? undefined : ''}
      data-heard={isInMenu || undefined}
    >
      {back ? <BackLink {...back} /> : null}
      <div className={styles.headIn}>
        <div className={styles.titles}>
          <h1>{title}</h1>
          {subtitle ? <p>{subtitle}</p> : null}
        </div>
        {actions ? (
          <div className={styles.actions} data-page-actions>
            {actions}
          </div>
        ) : null}
      </div>
    </header>
  );
}

export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className={styles.back} data-back title={`Back to ${label}`}>
      <Icon name="back" size="sm" />
      <span>{label}</span>
    </Link>
  );
}

/** Things under each other, at the distance cards keep. */
export function Stack({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={join(styles.stack, className)}>{children}</div>;
}

/**
 * The frames every screen is built from; docs/reviews/12-panel.md says which uses which.
 * `three`: left, main, right. `rail`: main, right. `work`: main and a wider tool panel.
 * `single`: one column for forms and reading.
 */
export function Frame({
  kind,
  left,
  right,
  after,
  children,
}: {
  kind: 'three' | 'rail' | 'work' | 'single';
  left?: ReactNode;
  right?: ReactNode;
  /** Under the main column; on a phone it comes after the right one. */
  after?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={join(styles.frame, styles[kind], after ? styles.withAfter : undefined)}>
      {left ? <div className={join(styles.stack, styles.left)}>{left}</div> : null}
      <div className={styles.stack}>{children}</div>
      {right ? <div className={join(styles.stack, styles.right)}>{right}</div> : null}
      {after ? <div className={join(styles.stack, styles.after)}>{after}</div> : null}
    </div>
  );
}
