'use client';

import { useLayoutEffect, useMemo, useRef } from 'react';
import { buildResume } from '../../build';
import type { Finding, Place } from '../../review/types';
import type { ResumeSettings, ResumeSource } from '../../types';
import { ResumeSheet } from '../ResumeSheet';
import styles from './review.module.css';

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Which words on the sheet a place stands for: a selector and the text to look for in it. */
function targetOf(
  place: Place,
  source: ResumeSource,
  { extras }: ResumeSettings,
): { within: string; text: string | null; nth: number } | null {
  switch (place.kind) {
    case 'line': {
      const lines = source.experience.flatMap((job, at) =>
        job.highlights.map((text, line) => ({ at, line, text: oneLine(text) })),
      );
      const index = lines.findIndex((one) => one.at === place.job && one.line === place.line);
      const text = lines[index]?.text;
      if (!text) return null;
      const nth = lines.slice(0, index).filter((one) => one.text === text).length;
      return { within: '[data-part] li, [data-part] p', text, nth };
    }
    case 'job': {
      const job = source.experience[place.job];
      return job
        ? {
            within: '[data-part="experience"] p',
            text: oneLine(job.title),
            nth: source.experience
              .slice(0, place.job)
              .filter((one) => oneLine(one.title) === oneLine(job.title)).length,
          }
        : null;
    }
    case 'headline':
      return source.headline
        ? { within: '[data-part="contact"] p', text: oneLine(source.headline), nth: 0 }
        : { within: '[data-part="contact"]', text: null, nth: 0 };
    case 'contact':
      // The line of contact details, and not the name above it.
      return {
        within:
          '[data-part="contact"]:last-of-type > :last-child, [data-part="contact"] > :last-child',
        text: null,
        nth: 0,
      };
    case 'summary':
    case 'skills':
      return { within: `[data-part="${place.kind}"]`, text: null, nth: 0 };
    case 'extra': {
      const isProject = place.list === 'project';
      // Every line of the part, in the order it is drawn, and which of them this is.
      const lines =
        place.list === 'project'
          ? extras.projects.flatMap((one) => one.points)
          : extras[place.list];
      const index = isProject
        ? extras.projects.slice(0, place.at).flatMap((one) => one.points).length + place.line
        : place.line;
      const text = oneLine(lines[index] ?? '');
      if (!text) return null;
      return {
        within: isProject
          ? '[data-part="projects"] li, [data-part="projects"] p'
          : '[data-part="extras"] li, [data-part="extras"] p',
        text,
        nth: lines.slice(0, index).filter((one) => oneLine(one) === text).length,
      };
    }
    default:
      return null;
  }
}

/**
 * The resume itself, with what needs work marked on it. The marks are put on after it is drawn,
 * by the words, so every design of the sheet can be marked without knowing about it.
 */
export function MarkedSheet({
  source,
  settings,
  open,
  current,
  onPick,
}: {
  /** As it would be with what is picked now. */
  source: ResumeSource;
  settings: ResumeSettings;
  open: Finding[];
  current: Finding | null;
  onPick: (id: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const document = useMemo(() => buildResume(source, settings), [source, settings]);
  const currentId = current?.id ?? null;

  useLayoutEffect(() => {
    const root = box.current;
    if (!root) return;
    for (const old of root.querySelectorAll('[data-mark]')) {
      old.removeAttribute('data-mark');
      old.removeAttribute('data-finding');
    }
    const find = (finding: Finding) => {
      const target = targetOf(finding.place, source, settings);
      if (!target) return null;
      const all = [...root.querySelectorAll<HTMLElement>(target.within)];
      return target.text === null
        ? (all[0] ?? null)
        : (all.filter((one) => one.textContent === target.text)[target.nth] ?? null);
    };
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
  }, [document, source, settings, open, current, currentId]);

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
      <ResumeSheet document={document} look={settings} />
    </div>
  );
}
