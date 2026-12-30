'use client';

import { useEffect } from 'react';
import { wheelMove } from './page-first';

/** The room a part keeps under it. */
const FOOT = 16;

/** Wheel events closer together than this are one movement of the hand. */
const ONE_MOVE_MS = 180;

/** The part under the pointer that scrolls by itself, within `box`. */
function partUnder(target: Element, box: Element): Element | null {
  for (let at: Element | null = target; at; at = at.parentElement) {
    const { overflowY } = getComputedStyle(at);
    if (/auto|scroll/.test(overflowY) && at.scrollHeight > at.clientHeight + 1) return at;
    if (at === box) return null;
  }
  return null;
}

/**
 * A part with `data-page-first` scrolls by itself, and is as tall as the window. While some of it
 * is still below the window, the wheel moves the page: the title and the filters over it go away
 * first, and nothing stands still around a small opening. Once all of it is in view the wheel moves
 * the part, and at its top it moves the page back.
 */
export function PageFirst() {
  useEffect(() => {
    let lastAt = 0;
    let startedAtTop = true;
    const onWheel = (event: WheelEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.shiftKey) return;
      if (Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      const target = event.target instanceof Element ? event.target : null;
      const box = target?.closest('[data-page-first]');
      if (!target || !box || target.closest('textarea, select, dialog, [popover]')) return;
      const part = partUnder(target, box);
      const partTop = part?.scrollTop ?? 0;
      const now = event.timeStamp;
      if (now - lastAt > ONE_MOVE_MS) startedAtTop = partTop <= 0;
      lastAt = now;
      const page = document.documentElement;
      const by = wheelMove({
        delta: event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY,
        below: box.getBoundingClientRect().bottom - window.innerHeight + FOOT,
        pageTop: window.scrollY,
        pageLeft: page.scrollHeight - page.clientHeight - window.scrollY,
        partTop,
        startedAtTop,
      });
      if (by === 0) return;
      const from = box.getBoundingClientRect().bottom;
      window.scrollBy({ top: by, behavior: 'instant' });
      // It stands still already, taller than the window: the page would only leave without it.
      if (by > 0 && Math.abs(box.getBoundingClientRect().bottom - from) < 0.5) {
        window.scrollBy({ top: -by, behavior: 'instant' });
        return;
      }
      if (event.cancelable) event.preventDefault();
    };
    // Not passive: the wheel is taken over while the page moves.
    document.addEventListener('wheel', onWheel, { passive: false });
    return () => document.removeEventListener('wheel', onWheel);
  }, []);
  return null;
}
