'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { closeTipAction } from '@/app/actions/guide';
import { reach } from '@/components/forms';
import { isTipOn } from '../tips';
import type { TipView } from '../types';
import styles from './tip.module.css';

/** Closed in this window: the frame can outlive the page it was drawn with. */
const closed = new Set<string>();
export const forgetClosedTips = () => closed.clear();

/** Something is open over the page, and Escape belongs to that. */
const OPEN_OVER = 'dialog[open], [popover]:popover-open, #account-menu:not([hidden])';
/** The page settles first. */
const AFTER_MS = 500;
const GAP = 14;
const EDGE = 12;
const BAR = 64;
/** How far the ring stands off the control. */
const RING = 5;

/**
 * One tip at most on each page, beside the control it is about. It is drawn over the page but
 * lets every press through except the one on its own button, so it never stands in the way.
 */
export function TipHost({ tips }: { tips: TipView[] }) {
  const pathname = usePathname();
  const query = useSearchParams();
  const here = tips.filter((tip) => isTipOn(tip, pathname, query) && !closed.has(tip.id));
  if (here.length === 0) return null;
  return <OnePage key={pathname} tips={here} />;
}

const isSeen = (element: Element) =>
  element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden';
const anchorOf = (tip: TipView) =>
  [...document.querySelectorAll<HTMLElement>(tip.anchor)].find(isSeen) ?? null;

/** Whether it moves with the window and not with the page. */
function isPinned(element: HTMLElement): boolean {
  for (let at: HTMLElement | null = element; at; at = at.parentElement) {
    const { position } = getComputedStyle(at);
    if (position === 'fixed' || position === 'sticky') return true;
  }
  return false;
}

function OnePage({ tips }: { tips: TipView[] }) {
  const [found, setFound] = useState<{ tip: TipView; anchor: HTMLElement } | null>(null);
  const [isOver, setOver] = useState(false);
  const ids = tips.map((tip) => tip.id).join();

  // The control can come later than the page, and can be drawn again.
  useEffect(() => {
    if (isOver) return;
    let frame = 0;
    const look = () => {
      frame = 0;
      setFound((before) => {
        if (before && before.anchor.isConnected && isSeen(before.anchor)) return before;
        for (const tip of tips) {
          const anchor = anchorOf(tip);
          if (anchor) return { tip, anchor };
        }
        return null;
      });
    };
    const soon = () => {
      frame ||= requestAnimationFrame(look);
    };
    const watcher = new MutationObserver(soon);
    const timer = setTimeout(() => {
      look();
      watcher.observe(document.getElementById('main') ?? document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['hidden'],
      });
    }, AFTER_MS);
    window.addEventListener('resize', soon);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      watcher.disconnect();
      window.removeEventListener('resize', soon);
    };
    // `ids` stands for `tips`, which is a new list each time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, isOver]);

  const close = useCallback((tip: TipView) => {
    closed.add(tip.id);
    setOver(true);
    setFound(null);
    void reach(() => closeTipAction(tip.id));
  }, []);
  if (!found || isOver) return null;
  return <Bubble key={found.tip.id} {...found} onClose={close} />;
}

function Bubble({
  tip,
  anchor,
  onClose,
}: {
  tip: TipView;
  anchor: HTMLElement;
  onClose: (tip: TipView) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLSpanElement>(null);
  const id = useId();
  const [said, setSaid] = useState('');

  useLayoutEffect(() => {
    const bubble = box.current;
    if (!bubble) return;
    const pinned = isPinned(anchor);
    const place = () => {
      const at = anchor.getBoundingClientRect();
      const { offsetWidth: width, offsetHeight: height } = bubble;
      const wide = document.documentElement.clientWidth;
      // The sections stand along the foot of a phone, and along the top of everything else.
      const foot = wide <= 960 ? BAR : 0;
      const isUnder =
        at.bottom + GAP + height < window.innerHeight - foot || at.top - GAP - height < BAR;
      const middle = at.left + Math.min(at.width / 2, 160);
      // It stays over the part of the page its control is in: a tip on a list must not lie
      // across the buttons of what is open beside the list.
      let part = anchor.parentElement;
      while (part && part.getBoundingClientRect().width < width) part = part.parentElement;
      const room = part?.getBoundingClientRect();
      const first = Math.max(EDGE, room?.left ?? 0);
      const last = Math.min(wide - EDGE, room?.right ?? wide) - width;
      const left = Math.max(EDGE, Math.min(Math.max(first, middle - width / 2), last));
      const top = isUnder ? at.bottom + GAP : at.top - GAP - height;
      bubble.dataset.side = isUnder ? 'under' : 'over';
      const mark = ring.current;
      const x = pinned ? 0 : window.scrollX;
      const y = pinned ? 0 : window.scrollY;
      bubble.style.position = pinned ? 'fixed' : 'absolute';
      bubble.style.left = `${left + x}px`;
      bubble.style.top = `${top + y}px`;
      if (mark) {
        mark.style.position = bubble.style.position;
        mark.style.left = `${at.left + x - RING}px`;
        mark.style.top = `${at.top + y - RING}px`;
        mark.style.width = `${at.width + 2 * RING}px`;
        mark.style.height = `${at.height + 2 * RING}px`;
      }
      bubble.style.setProperty('--caret', `${Math.max(16, Math.min(middle - left, width - 16))}px`);
    };
    place();
    const watcher = new ResizeObserver(place);
    watcher.observe(document.body);
    watcher.observe(anchor);
    window.addEventListener('resize', place);
    if (pinned) window.addEventListener('scroll', place, { passive: true });
    return () => {
      watcher.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place);
    };
  }, [anchor]);

  useEffect(() => {
    // Said a moment after the region is there, or a screen reader does not notice it.
    const timer = setTimeout(() => setSaid(`Tip: ${tip.title}. ${tip.text}`), 100);
    return () => clearTimeout(timer);
  }, [tip]);

  useEffect(() => {
    const onUse = (event: Event) => {
      if (!(event.target instanceof Element)) return;
      const isUsed = tip.use ? event.target.closest(tip.use) : anchor.contains(event.target);
      if (isUsed) onClose(tip);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector(OPEN_OVER)) onClose(tip);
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
  }, [anchor, tip, onClose]);

  return (
    <>
      <p className="visually-hidden" role="status">
        {said}
      </p>
      <span ref={ring} className={styles.ring} aria-hidden="true" />
      <div
        ref={box}
        className={styles.tip}
        role="group"
        aria-labelledby={id}
        data-testid="tip"
        data-tip-id={tip.id}
      >
        <p id={id} className={styles.title}>
          {tip.title}
        </p>
        <p className={styles.text}>{tip.text}</p>
        <button
          type="button"
          onClick={() => {
            // The keyboard goes on from the control the tip was about.
            const next = anchor.matches('a, button, input')
              ? anchor
              : anchor.querySelector<HTMLElement>('a, button, input');
            if (box.current?.contains(document.activeElement)) next?.focus({ preventScroll: true });
            onClose(tip);
          }}
        >
          Got it
        </button>
      </div>
    </>
  );
}
