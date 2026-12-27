'use client';

import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui';
import styles from './clamp.module.css';

/** Long text that opens in place. Cut on a phone only, unless `isAlways`. */
export function Clamp({
  isLong,
  isAlways,
  label = 'Read all of it',
  children,
}: {
  /** Worked out from the text, so that short text never gets a button. */
  isLong: boolean;
  isAlways?: boolean;
  label?: string;
  children: ReactNode;
}) {
  const [isOpen, setOpen] = useState(false);
  if (!isLong || isOpen) return children;
  return (
    <div className={styles.clamp} data-always={isAlways || undefined}>
      <div className={styles.text}>{children}</div>
      <div className={styles.more}>
        <Button size="sm" onClick={() => setOpen(true)}>
          {label}
        </Button>
      </div>
    </div>
  );
}
