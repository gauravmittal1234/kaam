'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Button, Icon } from '@/components/ui';
import styles from './matches.module.css';

/**
 * "More": what is done less often. A button that opens a panel of ordinary links and
 * buttons, like the account menu, so Tab moves through them the way it does on the rest of
 * the page. Escape closes it and goes back to the button.
 */
export function MoreMenu({ about, children }: { about: string; children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!isOpen) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setIsOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setIsOpen(false);
      button.current?.querySelector('button')?.focus();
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
      className={styles.more}
      onBlur={(event) => {
        // Tabbing out of the last item. A press on nothing in particular has no next target.
        if (event.relatedTarget && !root.current?.contains(event.relatedTarget)) setIsOpen(false);
      }}
    >
      <div ref={button}>
        <Button
          aria-expanded={isOpen}
          aria-controls={panelId}
          onClick={() => setIsOpen((open) => !open)}
        >
          More
          <span className="visually-hidden"> for {about}</span>
          <Icon name="down" size="sm" />
        </Button>
      </div>
      <div id={panelId} className={styles.morePanel} hidden={!isOpen}>
        {children}
      </div>
    </div>
  );
}
