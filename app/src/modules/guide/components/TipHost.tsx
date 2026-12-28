'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { closeTipAction } from '@/app/actions/guide';
import { reach } from '@/components/forms';
import { TipProvider } from '@/components/ui';
import { isTipOn } from '../tips';
import type { TipView } from '../types';

/** Closed in this window: the frame can outlive the page it was drawn with. */
const closed = new Set<string>();
export const forgetClosedTips = () => closed.clear();

/** Something is open over the page, and Escape belongs to that. */
const OPEN_OVER = 'dialog[open], [popover]:popover-open, #account-menu:not([hidden])';
const TIPPED = 'data-tipped';

const isSeen = (element: Element) =>
  element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden';
/** The control a tip is about. There can be two, one for a wide screen and one for a phone. */
const anchorOf = (tip: TipView) =>
  [...document.querySelectorAll<HTMLElement>(tip.anchor)].find(isSeen) ?? null;

/**
 * The frame of a page, with one tip at most. The page says where the tip stands (`TipSlot`), so
 * it comes with the page, moves nothing afterwards and covers nothing.
 */
export function TipHost({ tips, children }: { tips: TipView[]; children: ReactNode }) {
  const pathname = usePathname();
  const query = useSearchParams();
  // Once a tip was closed here, the page has had its one.
  const [doneAt, setDoneAt] = useState<string | null>(null);
  const tip =
    doneAt === pathname
      ? null
      : (tips.find((item) => isTipOn(item, pathname, query) && !closed.has(item.id)) ?? null);
  const id = tip?.id;

  const close = useCallback(() => {
    if (!id) return;
    closed.add(id);
    setDoneAt(pathname);
    void reach(() => closeTipAction(id));
  }, [id, pathname]);
  return (
    <TipProvider
      tip={tip}
      onClose={() => {
        // The keyboard goes on from the control the tip was about.
        const anchor = tip && anchorOf(tip);
        const control = 'a, button, input';
        (anchor?.matches(control) ? anchor : anchor?.querySelector<HTMLElement>(control))?.focus({
          preventScroll: true,
        });
        close();
      }}
    >
      {children}
      {tip ? <Attached key={tip.id} tip={tip} onClose={close} /> : null}
    </TipProvider>
  );
}

/** What goes with a tip while it stands: its control is marked, and it is read out once. */
function Attached({ tip, onClose }: { tip: TipView; onClose: () => void }) {
  const [said, setSaid] = useState('');

  // The control can come later than the page, and can be drawn again.
  useEffect(() => {
    let marked: HTMLElement | null = null;
    let frame = 0;
    const look = () => {
      frame = 0;
      const isUp = document.querySelector(`[data-tip-id="${tip.id}"][data-live]`) !== null;
      const anchor = isUp ? anchorOf(tip) : null;
      if (isUp) setSaid(`Tip: ${tip.title}. ${tip.text}`);
      if (anchor === marked) return;
      marked?.removeAttribute(TIPPED);
      anchor?.setAttribute(TIPPED, '');
      marked = anchor;
    };
    const soon = () => {
      frame ||= requestAnimationFrame(look);
    };
    soon();
    const watcher = new MutationObserver(soon);
    watcher.observe(document.getElementById('main') ?? document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['hidden', 'data-live'],
    });
    window.addEventListener('resize', soon);
    return () => {
      cancelAnimationFrame(frame);
      watcher.disconnect();
      window.removeEventListener('resize', soon);
      marked?.removeAttribute(TIPPED);
    };
  }, [tip]);

  useEffect(() => {
    const isUp = () => document.querySelector(`[data-tip-id="${tip.id}"][data-live]`) !== null;
    const onUse = (event: Event) => {
      // Standing is enough here: a quick hand can use the control a moment before the mark is on it.
      const stands = document.querySelector(`[data-tip-id="${tip.id}"]`) !== null;
      if (!stands || !(event.target instanceof Element)) return;
      if (event.target.closest(tip.use ?? tip.anchor)) onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && isUp() && !document.querySelector(OPEN_OVER)) onClose();
    };
    document.addEventListener('click', onUse);
    document.addEventListener('input', onUse);
    // Before anything that Escape closes has gone.
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('click', onUse);
      document.removeEventListener('input', onUse);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [tip, onClose]);

  return (
    <p className="visually-hidden" role="status">
      {said}
    </p>
  );
}
