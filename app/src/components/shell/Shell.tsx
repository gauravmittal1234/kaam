import type { ReactNode } from 'react';
import { PageFirst } from './PageFirst';
import styles from './Shell.module.css';

/** The page area under the top bar. `narrow` is for a single small card (sign-in). */
export function Shell({
  children,
  narrow,
  tabs,
}: {
  children: ReactNode;
  narrow?: boolean;
  /** The screen has section tabs, which sit along the bottom on a phone. */
  tabs?: boolean;
}) {
  return (
    <main
      id="main"
      tabIndex={-1}
      className={[styles.shell, narrow && styles.narrow, tabs && styles.withTabs]
        .filter(Boolean)
        .join(' ')}
    >
      {tabs ? <PageFirst /> : null}
      {children}
    </main>
  );
}
