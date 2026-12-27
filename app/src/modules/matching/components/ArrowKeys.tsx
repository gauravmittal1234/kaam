'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { PANE_FROM } from './PickLink';

/**
 * Up and down go through the jobs of a list, and the job beside it follows. Only while the
 * keyboard is on a job, or on nothing at all: in a field or a menu the keys keep their use.
 */
export function ArrowKeys({ children, className }: { children: ReactNode; className?: string }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      if (event.defaultPrevented || !window.matchMedia(PANE_FROM).matches) return;
      const links = [...(root.current?.querySelectorAll<HTMLAnchorElement>('a[data-pick]') ?? [])];
      const on = document.activeElement;
      const isOnJob = links.some((link) => link === on);
      if (!isOnJob && on !== document.body) return;
      if (document.querySelector('dialog[open]')) return;
      const from = isOnJob
        ? links.findIndex((link) => link === on)
        : links.findIndex((link) => link.getAttribute('aria-current') === 'true');
      const next = links[from + (event.key === 'ArrowDown' ? 1 : -1)];
      if (!next) return;
      event.preventDefault();
      next.focus({ preventScroll: true });
      next.scrollIntoView({ block: 'nearest' });
      next.click();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div ref={root} className={className}>
      {children}
    </div>
  );
}
