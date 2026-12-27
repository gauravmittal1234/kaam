'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/ui';
import styles from './groups.module.css';

export interface MenuItem {
  label: string;
  onPick: () => void;
  /** Takes something away: shown in red, last. */
  isDanger?: boolean;
}

/** The rarely used things about a post, a comment or a member. Plain buttons, so Tab moves through them. */
export function MoreMenu({ about, items }: { about: string; items: MenuItem[] }) {
  const [isOpen, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [isOpen]);

  if (items.length === 0) return null;
  return (
    <div
      className={styles.more}
      ref={root}
      onBlur={(event) => {
        if (event.relatedTarget && !root.current?.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        className={styles.moreButton}
        aria-expanded={isOpen}
        aria-label={`More about ${about}`}
        title="More"
        onClick={() => setOpen(!isOpen)}
      >
        <Icon name="more" />
      </button>
      {isOpen ? (
        <ul className={styles.morePanel}>
          {items.map((item) => (
            <li key={item.label}>
              <button
                type="button"
                data-danger={item.isDanger || undefined}
                onClick={() => {
                  setOpen(false);
                  button.current?.focus();
                  item.onPick();
                }}
              >
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
