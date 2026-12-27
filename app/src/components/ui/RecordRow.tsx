import Link from 'next/link';
import type { HTMLAttributes, ReactNode } from 'react';
import styles from './RecordRow.module.css';

const join = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');

/** Rows under each other. Put it in a `Card`, in the list of a `SplitView`, or on the page. */
export function RecordList({
  label,
  title,
  className,
  children,
  ...rest
}: {
  /** What the list is, when no title shows. */
  label?: string;
  /** A small heading over the rows, for a list in parts. */
  title?: string;
  children: ReactNode;
} & Omit<HTMLAttributes<HTMLElement>, 'title'>) {
  return (
    <section {...rest} className={join(styles.part, className)} aria-label={title ?? label}>
      {title ? <h2 className={styles.partTitle}>{title}</h2> : null}
      <ul className={styles.list}>{children}</ul>
    </section>
  );
}

export interface RecordRowProps extends Omit<HTMLAttributes<HTMLLIElement>, 'title'> {
  /** Where the whole row leads. */
  href?: string;
  /** An `Avatar`, a `CompanyMark` or a `DateMark`, size md or lg. */
  picture?: ReactNode;
  /** The one strong line: the name of the person, role or company. */
  title: string;
  /** Read out with the title, not shown. For what the picture or the page already says. */
  hiddenTitle?: string;
  /** The one quiet line. It is cut, never wrapped. */
  detail?: ReactNode;
  /** At the edge, on the title's line: a figure, an amount, a day, one word of status. */
  value?: ReactNode;
  /** `needs` when the value asks the reader for something, `strong` for a figure that matters. */
  valueTone?: 'quiet' | 'strong' | 'needs';
  /** How many are new. Makes the row unread. */
  count?: number;
  countLabel?: string;
  /** One button or menu, beside the link of the row. */
  action?: ReactNode;
  isUnread?: boolean;
  /** This one is open beside the list. */
  isCurrent?: boolean;
  /** Keep the page where it is when the row is opened, for a list beside a pane. */
  isInPlace?: boolean;
}

/** One person, role, session or application. Two lines of text, on every screen. */
export function RecordRow({
  href,
  picture,
  title,
  hiddenTitle,
  detail,
  value,
  valueTone = 'quiet',
  count = 0,
  countLabel = 'unread',
  action,
  isUnread = count > 0,
  isCurrent,
  isInPlace,
  className,
  ...rest
}: RecordRowProps) {
  const name = (
    <>
      {title}
      {hiddenTitle ? <span className="visually-hidden">, {hiddenTitle}</span> : null}
    </>
  );
  return (
    <li
      {...rest}
      className={join(styles.row, className)}
      data-unread={isUnread || undefined}
      data-current={isCurrent || undefined}
      data-link={href ? true : undefined}
    >
      {picture ? <span className={styles.picture}>{picture}</span> : null}
      <div className={styles.text}>
        <div className={styles.line}>
          {href ? (
            <Link
              href={href}
              className={styles.title}
              aria-current={isCurrent ? 'true' : undefined}
              scroll={isInPlace ? false : undefined}
            >
              {name}
            </Link>
          ) : (
            <span className={styles.title}>{name}</span>
          )}
          {value ? (
            <span className={styles.value} data-tone={valueTone}>
              {value}
            </span>
          ) : null}
        </div>
        {detail || count > 0 ? (
          <div className={styles.line}>
            <div className={styles.detail}>{detail}</div>
            {count > 0 ? (
              <span className={styles.count}>
                {count > 99 ? '99+' : count}
                <span className="visually-hidden"> {countLabel}</span>
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
      {action ? <div className={styles.action}>{action}</div> : null}
    </li>
  );
}

/** A day as a picture, for a row about an interview or a session. */
export function DateMark({ day, month }: { day: string; month: string }) {
  return (
    <span className={styles.date} aria-hidden="true">
      <b>{day}</b>
      <span>{month}</span>
    </span>
  );
}

/** The shape of a list that is on its way. */
export function RowSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className={styles.list} aria-hidden="true">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className={`${styles.row} ${styles.ghost}`}>
          <i />
          <div className={styles.text}>
            <b />
            <span />
          </div>
        </div>
      ))}
    </div>
  );
}
