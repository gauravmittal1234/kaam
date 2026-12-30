'use client';

import { useId, useState, type ReactNode } from 'react';
import { Icon } from '@/components/ui';
import styles from './market.module.css';

/** What a phone keeps for a press, under the one figure and its button. With room it is there. */
export function MoreOnPhone({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  const [isOpen, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={styles.moreOnPhone}
        aria-expanded={isOpen}
        aria-controls={id}
        onClick={() => setOpen(!isOpen)}
      >
        {label}
        <Icon name="down" size="sm" />
      </button>
      <div id={id} className={styles.onlyOpen} data-open={isOpen || undefined}>
        {children}
      </div>
    </>
  );
}
