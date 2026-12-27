import type { ReactNode } from 'react';
import styles from './Board.module.css';

export interface BoardColumn {
  key: string;
  title: string;
  /** How many there are, when it is more than what is shown. */
  count?: number;
  /** Marks a column that asks something of the reader. */
  isYours?: boolean;
  /** `BoardCard`s. An empty column keeps its place. */
  children?: ReactNode;
}

/**
 * Stages side by side, for people or applications that move from one to the next. All of them
 * fit a wide screen: a stage with nobody in it is narrow. On a phone one column fills the screen
 * and the edge of the next one shows; a swipe goes to it.
 */
export function Board({
  label,
  columns,
  empty = 'Nobody here',
  ...rest
}: {
  label: string;
  columns: BoardColumn[];
  /** What an empty column says. */
  empty?: string;
  'data-testid'?: string;
}) {
  return (
    <div
      className={styles.board}
      role="region"
      aria-label={label}
      tabIndex={0}
      data-testid={rest['data-testid']}
    >
      {columns.map(({ key, title, count, isYours, children }) => (
        <section
          key={key}
          className={styles.column}
          aria-label={title}
          data-stage={key}
          data-empty={count ? undefined : ''}
        >
          <h2 data-yours={isYours || undefined}>
            <b>{title}</b>
            <span>{(count ?? 0).toLocaleString('en-IN')}</span>
          </h2>
          {count ? <ul>{children}</ul> : <p className={styles.empty}>{empty}</p>}
        </section>
      ))}
    </div>
  );
}

/** One card on a `Board`: a picture and a name, one line of what it is, one line of what now. */
export function BoardCard({
  picture,
  title,
  detail,
  foot,
  ...rest
}: {
  picture?: ReactNode;
  /** A link. The whole card opens it. */
  title: ReactNode;
  detail?: ReactNode;
  foot?: ReactNode;
  'data-testid'?: string;
}) {
  return (
    <li className={styles.card} data-testid={rest['data-testid']}>
      <div className={styles.who}>
        {picture}
        <h3>{title}</h3>
      </div>
      {detail ? <p className={styles.detail}>{detail}</p> : null}
      {foot ? <div className={styles.foot}>{foot}</div> : null}
    </li>
  );
}
