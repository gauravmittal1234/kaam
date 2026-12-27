'use client';

import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';

/** The row the keyboard was on when it opened another page, which draws the list anew. */
let movedTo: string | null = null;

const STEP: Record<string, number> = { ArrowDown: 1, j: 1, ArrowUp: -1, k: -1 };

/** Up, Down, J and K walk through the links of a list and open them, while it has the keyboard. */
export function ListKeys({ className, children }: { className?: string; children: ReactNode }) {
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const links = [...(list.current?.querySelectorAll<HTMLAnchorElement>('li a[href]') ?? [])];
    const again = movedTo ? links.find((link) => link.getAttribute('href') === movedTo) : undefined;
    movedTo = null;
    if (again) again.focus({ preventScroll: true });
    // Only the list moves, never the page around it.
    const current = links.find((link) => link.hasAttribute('aria-current'))?.closest('li');
    const box = list.current;
    if (!box || !current) return;
    const row = current.getBoundingClientRect();
    const view = box.getBoundingClientRect();
    if (row.top < view.top || row.bottom > view.bottom) {
      box.scrollTop += row.top - view.top - (view.height - row.height) / 2;
    }
  }, []);

  const move = (event: KeyboardEvent) => {
    const step = STEP[event.key];
    if (!step || event.metaKey || event.ctrlKey || event.altKey) return;
    const links = [...(list.current?.querySelectorAll<HTMLAnchorElement>('li a[href]') ?? [])];
    const next = links[links.indexOf(document.activeElement as HTMLAnchorElement) + step];
    if (!links.includes(document.activeElement as HTMLAnchorElement)) return;
    event.preventDefault();
    if (!next) return;
    next.focus();
    next.closest('li')?.scrollIntoView({ block: 'nearest' });
    // On a phone opening one covers the list, so there the keys only move.
    if (window.matchMedia('(min-width: 961px)').matches) {
      movedTo = next.getAttribute('href');
      next.click();
    }
  };

  return (
    <div ref={list} className={className} onKeyDown={move}>
      {children}
    </div>
  );
}

/** Put at the end of a part that scrolls: it opens there. */
export function StartAtEnd() {
  const mark = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const part = mark.current?.parentElement;
    if (part) part.scrollTop = part.scrollHeight;
  }, []);
  return <span ref={mark} hidden />;
}
