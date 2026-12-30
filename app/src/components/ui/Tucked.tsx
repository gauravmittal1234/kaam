'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import styles from './Tucked.module.css';

/** A dialog that one of the things inside opened. The menu waits under it, to take the focus back. */
const isInDialog = (target: EventTarget | null) =>
  target instanceof Element &&
  target.closest('dialog, [role="dialog"], [role="alertdialog"]') !== null;

/**
 * What a page also offers. With room it stands in the open, as if this were not here. On a phone
 * it is behind one button, so the screen keeps one thing to do. The same links and buttons both
 * times, never two copies.
 */
export function Tucked({
  label = 'More',
  icon = 'more',
  children,
}: {
  /** The name of the button on a phone. */
  label?: string;
  icon?: IconName;
  children: ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!isOpen) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node) && !isInDialog(event.target)) {
        setIsOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || isInDialog(event.target)) return;
      setIsOpen(false);
      root.current?.querySelector('button')?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [isOpen]);

  return (
    <div
      ref={root}
      className={styles.root}
      data-open={isOpen || undefined}
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (next && !root.current?.contains(next) && !isInDialog(next)) setIsOpen(false);
      }}
    >
      <div className={styles.button}>
        <Button
          iconOnly
          aria-label={label}
          aria-expanded={isOpen}
          aria-controls={id}
          onClick={() => setIsOpen(!isOpen)}
        >
          <Icon name={icon} />
        </Button>
      </div>
      <div id={id} className={styles.things}>
        {children}
      </div>
    </div>
  );
}
