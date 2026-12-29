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

/** Closer to the end than this, the reader is following what is written. */
const NEAR_END = 120;

/**
 * Put at the end of a part that scrolls: it opens there, and stays there as more is written or as
 * the part gets smaller, such as over a phone's keyboard. Whoever has scrolled up to read is left
 * alone, unless they are the one writing: what they send is always shown to them.
 */
export function StartAtEnd() {
  const mark = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const part = mark.current?.parentElement;
    if (!part) return;
    let isFollowing = true;
    const toEnd = () => {
      part.scrollTop = part.scrollHeight;
      isFollowing = true;
    };
    const onScroll = () => {
      isFollowing = part.scrollHeight - part.clientHeight - part.scrollTop < NEAR_END;
    };
    const isWriting = () => {
      const { activeElement } = document;
      return (
        activeElement instanceof HTMLTextAreaElement &&
        part.parentElement?.contains(activeElement) === true
      );
    };
    toEnd();
    const written = new MutationObserver((changes) => {
      const isNew = changes.some(({ addedNodes }) =>
        [...addedNodes].some((node) => node instanceof HTMLLIElement),
      );
      if (isNew && (isFollowing || isWriting())) toEnd();
    });
    written.observe(part, { childList: true, subtree: true });
    const resized = new ResizeObserver(() => {
      if (isFollowing) toEnd();
    });
    resized.observe(part);
    // What is in it can get longer after it opened, as when the letters arrive.
    for (const child of part.children) resized.observe(child);
    part.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      written.disconnect();
      resized.disconnect();
      part.removeEventListener('scroll', onScroll);
    };
  }, []);
  return <span ref={mark} hidden />;
}
