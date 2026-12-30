import type { ReactNode } from 'react';
import { BackLink } from './Page';
import { ListKeys, StartAtEnd } from './split-moves';
import styles from './SplitView.module.css';

/**
 * A list with the chosen one beside it, down to the foot of the window. Each part scrolls by
 * itself, so the place in the list is kept; what stands over them goes away first. On a phone the list is the page, and the chosen one
 * takes the whole screen over it.
 */
export function SplitView({
  isOpen,
  toolbar,
  list,
  aside,
  children,
}: {
  /** The address names one of the list. On a phone it is then the only thing on the screen. */
  isOpen: boolean;
  /** Over both parts: the title of the page, tabs, a filter. */
  toolbar?: ReactNode;
  /** A `SplitList`. */
  list: ReactNode;
  /** Facts about the chosen one, on screens of 1200 and wider. Never the only place for them. */
  aside?: ReactNode;
  /** A `SplitPane`, or what stands in its place. */
  children: ReactNode;
}) {
  return (
    <div className={styles.split} data-fill data-open={isOpen || undefined}>
      {toolbar ? <div className={styles.toolbar}>{toolbar}</div> : null}
      <div className={styles.panes} data-aside={aside ? true : undefined} data-page-first>
        <div className={styles.side}>{list}</div>
        <div className={styles.pane}>{children}</div>
        {aside ? <aside className={styles.aside}>{aside}</aside> : null}
      </div>
    </div>
  );
}

/** The list of a `SplitView`. The arrow keys, or J and K, open the next one and the one before. */
export function SplitList({ head, children }: { head?: ReactNode; children: ReactNode }) {
  return (
    <>
      {head ? <header className={styles.listHead}>{head}</header> : null}
      <ListKeys className={styles.listBody}>{children}</ListKeys>
    </>
  );
}

/** The chosen one: who or what it is at the top, what to do at the foot, the rest between. */
export function SplitPane({
  label,
  back,
  head,
  foot,
  startAtEnd,
  children,
  ...rest
}: {
  /** Names the part that scrolls, for the keyboard and a screen reader. */
  label: string;
  /** The list, for a phone. */
  back: { href: string; label: string };
  head: ReactNode;
  foot?: ReactNode;
  /** A conversation opens at its newest words. */
  startAtEnd?: boolean;
  children: ReactNode;
  'data-testid'?: string;
}) {
  return (
    <div className={styles.one} data-testid={rest['data-testid']}>
      <header className={styles.head}>
        <div className={styles.back}>
          <BackLink {...back} />
        </div>
        {head}
      </header>
      {/* A part that scrolls has to be reachable by keyboard. */}
      <div className={styles.scroll} role="region" aria-label={label} tabIndex={0}>
        {children}
        {startAtEnd ? <StartAtEnd /> : null}
      </div>
      {foot ? <footer className={styles.foot}>{foot}</footer> : null}
    </div>
  );
}
