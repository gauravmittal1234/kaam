import type { ReactNode } from 'react';
import styles from './ActionBar.module.css';

/**
 * The main thing to do, always in reach. It is part of the page, last in its column: it keeps
 * its own space there, and stays at the foot of the window while the column is longer.
 */
export function ActionBar({
  note,
  isPhoneOnly,
  children,
  ...rest
}: {
  /** One short line beside the buttons: what goes to whom, or what is still missing. */
  note?: ReactNode;
  /** Where a wide screen has the action in view already. */
  isPhoneOnly?: boolean;
  /** One filled button, and at most two quiet ones. */
  children: ReactNode;
  'data-testid'?: string;
}) {
  return (
    <div
      className={styles.bar}
      data-action-bar
      data-phone-only={isPhoneOnly || undefined}
      data-testid={rest['data-testid']}
    >
      {note ? <div className={styles.note}>{note}</div> : null}
      <div className={styles.buttons}>{children}</div>
    </div>
  );
}
