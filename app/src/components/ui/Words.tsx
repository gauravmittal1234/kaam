import type { ReactNode } from 'react';
import styles from './phone.module.css';

/** Words only a wide screen has room for. Never consent, money, privacy or that AI wrote it. */
export const Wide = ({ children }: { children: ReactNode }) => (
  <span className={styles.wide}>{children}</span>
);

/** Heard on a phone and not seen: the form of the screen tells the eye. Seen on a wide one. */
export const Said = ({ children }: { children: ReactNode }) => (
  <span className={styles.said}>{children}</span>
);

/** The short words of a phone, in the place of a `Wide`. */
export const Short = ({ children }: { children: ReactNode }) => (
  <span className={styles.phone}>{children}</span>
);
