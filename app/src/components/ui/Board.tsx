import type { ReactNode } from 'react';
import styles from './Board.module.css';
import { BoardStages } from './BoardStages';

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

/** A title of more letters needs a wider column to stay on one line. */
const LONG_TITLE = 12;

/**
 * Stages side by side, for people or applications that move from one to the next. All of them
 * fit a wide screen: a stage with nobody in it is narrow. On a phone one column fills the screen
 * and the edge of the next one shows; a swipe goes to it, and so do the stages named above it.
 */
export function Board({
  label,
  columns,
  empty = 'Nobody here',
  isListOnPhone,
  ...rest
}: {
  label: string;
  columns: BoardColumn[];
  /** What an empty column says. */
  empty?: string;
  /** The stages under each other on a phone: for few cards, on a page about more than them. */
  isListOnPhone?: boolean;
  'data-testid'?: string;
}) {
  // The empty ones are left out on a phone, unless all of them are empty.
  const held = columns.filter(({ count }) => count);
  return (
    <div className={styles.whole}>
      {held.length > 1 && !isListOnPhone ? (
        <BoardStages stages={held.map(({ key, title, count = 0 }) => ({ key, title, count }))} />
      ) : null}
      <div
        className={styles.board}
        data-list={isListOnPhone || undefined}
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
            data-long={title.length > LONG_TITLE || undefined}
          >
            <h2 data-yours={isYours || undefined}>
              <b>{title}</b>
              <span>{(count ?? 0).toLocaleString('en-IN')}</span>
            </h2>
            {count ? <ul>{children}</ul> : <p className={styles.empty}>{empty}</p>}
          </section>
        ))}
      </div>
    </div>
  );
}

/** One card on a `Board`: a picture and a name, one line of what it is, one line of what now. */
export function BoardCard({
  picture,
  title,
  lead,
  detail,
  foot,
  menu,
  ...rest
}: {
  picture?: ReactNode;
  /** A link. The whole card opens it. */
  title: ReactNode;
  /** Over the detail and never cut: who it is about. */
  lead?: ReactNode;
  detail?: ReactNode;
  foot?: ReactNode;
  /** A small button at the top right, over the link that the card is. */
  menu?: ReactNode;
  'data-testid'?: string;
}) {
  return (
    <li className={styles.card} data-testid={rest['data-testid']}>
      <div className={styles.who}>
        {picture}
        <h3>{title}</h3>
        {menu ? <div className={styles.menu}>{menu}</div> : null}
      </div>
      {lead ? <div className={styles.lead}>{lead}</div> : null}
      {detail ? <p className={styles.detail}>{detail}</p> : null}
      {foot ? <div className={styles.foot}>{foot}</div> : null}
    </li>
  );
}
