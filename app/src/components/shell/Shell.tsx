import type { ReactNode } from 'react';
import styles from './Shell.module.css';

/** The page area under the top bar. `narrow` is for a single small card (sign-in). */
export function Shell({ children, narrow }: { children: ReactNode; narrow?: boolean }) {
  return (
    <main
      id="main"
      tabIndex={-1}
      className={[styles.shell, narrow && styles.narrow].filter(Boolean).join(' ')}
    >
      {children}
    </main>
  );
}
