'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import styles from './Tucked.module.css';

/** A dialog that one of the things inside opened. The menu waits under it, to take the focus back. */
const isInDialog = (target: EventTarget | null) =>
  target instanceof Element && target.closest('[role="dialog"], [role="alertdialog"]') !== null;

/**
 * What a page also offers. With room it stands in the open, as if this were not here. On a phone
 * it is behind one button, so the screen keeps one thing to do. The same links and buttons both
 * times, never two copies.
 */
export function Tucked({
  label = 'More',
  icon = 'more',
  word,
  children,
}: {
  /** The name of the button on a phone. */
  label?: string;
  icon?: IconName;
  /** With room too it is one button with this word, and a menu under it. Part of the label. */
  word?: string;
  children: ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const things = useRef<HTMLDivElement>(null);
  /** Something in here was pressed, and may have opened a dialog. */
  const wasPressed = useRef(false);
  const id = useId();

  // The menu closes under a dialog. What opened it is then out of sight and cannot take the
  // keyboard back when the dialog closes, so the button of the menu does.
  useEffect(() => {
    const onDialogClose = (event: Event) => {
      if (!wasPressed.current || !(event.target instanceof HTMLDialogElement)) return;
      wasPressed.current = false;
      // Nobody else took it: it is on nothing, or still in the dialog that is fading out.
      const now = document.activeElement;
      if (now === document.body || event.target.contains(now)) {
        root.current?.querySelector('button')?.focus();
      }
    };
    document.addEventListener('close', onDialogClose, true);
    return () => document.removeEventListener('close', onDialogClose, true);
  }, []);

  // On a phone a sheet from the foot, above everything else on the screen.
  useEffect(() => {
    const sheet = things.current;
    if (!isOpen || !sheet?.showPopover) return;
    sheet.showPopover();
    return () => sheet.hidePopover();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onPointer = (event: PointerEvent) => {
      const isBeside = event.target === things.current;
      if (
        isBeside ||
        (!root.current?.contains(event.target as Node) && !isInDialog(event.target))
      ) {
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
      data-tucked
      data-menu={word ? '' : undefined}
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (next && !root.current?.contains(next) && !isInDialog(next)) setIsOpen(false);
      }}
    >
      <div className={styles.button}>
        <Button
          iconOnly
          variant={word ? 'tonal' : 'outline'}
          aria-label={label}
          aria-expanded={isOpen}
          aria-controls={id}
          onClick={() => setIsOpen(!isOpen)}
        >
          <Icon name={icon} />
          {word ? <span className={styles.word}>{word}</span> : null}
        </Button>
      </div>
      <div ref={things} id={id} popover="manual" className={styles.things}>
        {/* What is finished with one press puts the sheet away: mark it with `data-done`. */}
        <div
          className={styles.sheet}
          onClickCapture={() => (wasPressed.current = true)}
          onClick={(event) => {
            if ((event.target as Element).closest('[data-done]')) setIsOpen(false);
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
