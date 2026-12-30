'use client';

import { useLayoutEffect, useMemo, useRef } from 'react';
import { layoutOf, type Month } from '../../layout';
import { spotOf } from '../../review/spot';
import type { AimJob, Finding, Place } from '../../review/types';
import type { ResumeSettings, ResumeSource } from '../../types';
import { Sheet } from '../Sheet';
import styles from './review.module.css';

/**
 * The resume itself, with what needs work marked on it. The marks are put on after it is drawn,
 * by the words, so every design of the sheet can be marked without knowing about it.
 */
export function MarkedSheet({
  source,
  settings,
  aim,
  now,
  open,
  current,
  onPick,
}: {
  /** As it would be with what is picked now. */
  source: ResumeSource;
  settings: ResumeSettings;
  aim: AimJob | null;
  now: Month;
  open: Finding[];
  current: Finding | null;
  onPick: (id: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const layout = useMemo(
    () => layoutOf(source, settings, { aim, now }),
    [source, settings, aim, now],
  );
  const currentId = current?.id ?? null;

  useLayoutEffect(() => {
    const root = box.current;
    if (!root) return;
    for (const old of root.querySelectorAll('[data-mark]')) {
      old.removeAttribute('data-mark');
      old.removeAttribute('data-finding');
    }
    const at = (place: Place): HTMLElement | null => {
      const spot = spotOf(place, source, settings);
      for (const within of spot?.within ?? []) {
        const all = [...root.querySelectorAll<HTMLElement>(within)];
        const same = spot?.text ? all.filter((one) => one.textContent === spot.text) : all;
        const element = same[spot?.nth ?? 0];
        if (element) return element;
      }
      // A template can leave a line out. Then its job is as near as it gets.
      return place.kind === 'line' ? at({ ...place, kind: 'job' }) : null;
    };
    const find = (finding: Finding) => at(finding.place);
    for (const finding of [...open].reverse()) {
      if (finding.id === currentId) continue;
      const element = find(finding);
      element?.setAttribute('data-mark', 'open');
      element?.setAttribute('data-finding', finding.id);
    }
    const now = current ? find(current) : null;
    if (now && current) {
      now.setAttribute('data-mark', 'now');
      now.setAttribute('data-finding', current.id);
    }
  }, [layout, source, settings, open, current, currentId]);

  // The marked line is brought into view inside the sheet's own space, never by moving the page.
  useLayoutEffect(() => {
    const root = box.current;
    const now = root?.querySelector<HTMLElement>('[data-mark="now"]');
    if (!root || !now || root.scrollHeight <= root.clientHeight) return;
    const top = now.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop;
    // Already in view: nothing moves.
    if (top >= root.scrollTop && top + now.offsetHeight <= root.scrollTop + root.clientHeight) {
      return;
    }
    const isStill = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    root.scrollTo({ top: top - root.clientHeight / 3, behavior: isStill ? 'auto' : 'smooth' });
  }, [currentId]);

  return (
    <div
      ref={box}
      className={styles.paper}
      data-page-first
      role="region"
      aria-label="Your resume, with what to improve marked"
      // It scrolls, so the keyboard must reach it.
      tabIndex={0}
      data-testid="review-sheet"
      // A shortcut for the pointer: Previous, Next and the groups reach every one of them too.
      onClick={(event) => {
        const id = (event.target as Element)
          .closest('[data-finding]')
          ?.getAttribute('data-finding');
        if (id) onPick(id);
      }}
    >
      <Sheet layout={layout} accent={settings.accent} contactNote="Your email and phone go here" />
    </div>
  );
}
