'use client';

import { useId, useState, type ReactNode } from 'react';
import { Icon } from '@/components/ui';
import styles from './prep.module.css';

/**
 * One line of a sheet: its name at the left, what is known at the right. On a phone the name is
 * a button and the rest waits behind it, so the whole sheet can be seen at once.
 */
export function SheetPart({
  title,
  note,
  isEmpty,
  isOpen = false,
  children,
}: {
  title: string;
  note?: string;
  /** Nothing is drawn. */
  isEmpty?: boolean;
  /** On a phone, open from the start. */
  isOpen?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const [open, setOpen] = useState(isOpen);
  if (isEmpty) return null;
  return (
    <section className={styles.sheetPart} data-open={open || undefined}>
      <h2>
        <span>{title}</span>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          {title}
          <Icon name="down" size="sm" />
        </button>
      </h2>
      <div id={id}>
        {note ? <p className={styles.note}>{note}</p> : null}
        {children}
      </div>
    </section>
  );
}
