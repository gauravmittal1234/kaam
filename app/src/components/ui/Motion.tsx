'use client';

import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import styles from './Motion.module.css';

/**
 * Things that come in: each child a moment after the one before, six at most. For what has just
 * appeared, never for a whole page that was only opened.
 */
export function Enter({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={[styles.enter, className].filter(Boolean).join(' ')}>{children}</div>;
}

/** A tick that draws itself. Only when something the person asked for is done. */
export function SuccessMark({ size = 'md' }: { size?: 'md' | 'lg' }) {
  return (
    <svg className={styles.success} data-size={size} viewBox="0 0 56 56" aria-hidden="true">
      <circle cx="28" cy="28" r="28" />
      <path d="M17 29l8 8 15-17" pathLength="1" />
    </svg>
  );
}

const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

/**
 * Rows that change places travel there. Put the ref on the list and `data-move-key` on each of
 * its children; `order` is anything that changes when their order does.
 */
export function useReorder<List extends HTMLElement>(order: string): RefObject<List | null> {
  const list = useRef<List>(null);
  const places = useRef(new Map<string, DOMRect>());
  useLayoutEffect(() => {
    const before = places.current;
    const after = new Map<string, DOMRect>();
    const isStill = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const box = list.current?.getBoundingClientRect();
    for (const child of list.current?.querySelectorAll<HTMLElement>('[data-move-key]') ?? []) {
      const key = child.dataset.moveKey as string;
      const now = child.getBoundingClientRect();
      // Measured from the list, so that scrolling in between moves nothing.
      const place = new DOMRect(now.x - (box?.x ?? 0), now.y - (box?.y ?? 0));
      after.set(key, place);
      const was = before.get(key);
      if (isStill || !was || (was.x === place.x && was.y === place.y)) continue;
      child.animate(
        [
          { transform: `translate(${was.x - place.x}px, ${was.y - place.y}px)` },
          { transform: 'none' },
        ],
        { duration: 320, easing: EASE },
      );
    }
    places.current = after;
  }, [order]);
  return list;
}
