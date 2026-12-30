'use client';

import { useState, type ReactNode } from 'react';
import { Button } from './Button';
import styles from './FilterSheet.module.css';
import { Icon } from './Icon';
import { Drawer } from './Overlay';

/**
 * The filters of a list on a phone: one button that says how many are on, and all of them in a
 * sheet, as on All jobs. With more room this is not here, and the page shows its filters in a row.
 */
export function FilterSheet({
  set,
  show,
  isBusy = false,
  onClear,
  children,
}: {
  /** How many are on. */
  set: number;
  /** What the button that closes the sheet says: "Show 12 people". */
  show: string;
  isBusy?: boolean;
  onClear: () => void;
  children: ReactNode;
}) {
  const [isOpen, setOpen] = useState(false);
  return (
    <>
      <Button
        className={styles.open}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => setOpen(true)}
      >
        <Icon name="sliders" />
        <span className="visually-hidden">Filters</span>
        {set > 0 ? (
          <span className={styles.count}>
            {set}
            <span className="visually-hidden"> on</span>
          </span>
        ) : null}
      </Button>
      <Drawer
        title="Filters"
        isOpen={isOpen}
        onClose={() => setOpen(false)}
        actions={
          <>
            <Button variant="primary" busy={isBusy} onClick={() => setOpen(false)}>
              {show}
            </Button>
            <Button variant="quiet" disabled={set === 0} onClick={onClear}>
              Clear all
            </Button>
          </>
        }
      >
        <div className={styles.fields}>{children}</div>
      </Drawer>
    </>
  );
}
