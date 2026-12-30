'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import own from './role.module.css';

/**
 * One row at the top of the pane, once the head of the job has been scrolled away: which job this
 * is, and its first button. Not there before, so nothing is said twice.
 */
export function SlimHead({ children }: { children: ReactNode }) {
  const mark = useRef<HTMLDivElement>(null);
  const [isShown, setShown] = useState(false);
  useEffect(() => {
    const head = mark.current?.nextElementSibling;
    const pane = mark.current?.closest('aside');
    if (!head || !pane) return;
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.rootBounds) return;
        // Out at the top. A pane that is not drawn, as on a phone, has no head that left.
        setShown(
          !entry.isIntersecting && entry.boundingClientRect.bottom <= entry.rootBounds.top + 1,
        );
      },
      { root: pane },
    );
    seen.observe(head);
    return () => seen.disconnect();
  }, []);
  return (
    <div ref={mark} className={own.slimAt}>
      {isShown ? (
        <div className={own.slim} data-testid="slim-head">
          {children}
        </div>
      ) : null}
    </div>
  );
}
