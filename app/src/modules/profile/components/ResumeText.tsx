'use client';

import { useEffect, useRef } from 'react';
import styles from './check.module.css';

/** The resume's own words, as they stand in it. What is looked at beside it is marked here. */
export function ResumeText({
  lines,
  found,
  near,
}: {
  lines: string[];
  /** Lines something was read from. */
  found: ReadonlySet<number>;
  /** The line that comes nearest to what is being asked. */
  near: number | null;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const first = near ?? Math.min(...found, Infinity);
  useEffect(() => {
    const box = sheet.current;
    const line = box?.querySelector<HTMLElement>(`[data-at="${first}"]`);
    if (!box || !line) return;
    const isInView =
      line.offsetTop >= box.scrollTop &&
      line.offsetTop + line.offsetHeight <= box.scrollTop + box.clientHeight;
    if (isInView) return;
    const isStill = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    box.scrollTo({ top: line.offsetTop - 48, behavior: isStill ? 'instant' : 'smooth' });
  }, [first]);
  return (
    <div
      ref={sheet}
      data-page-first
      className={styles.sheet}
      tabIndex={0}
      role="group"
      aria-label="Resume text"
    >
      {lines.map((line, at) =>
        line.trim() ? (
          <p
            key={at}
            data-at={at}
            data-on={at === near ? 'near' : found.has(at) ? 'found' : undefined}
          >
            <span>{line}</span>
          </p>
        ) : (
          <br key={at} />
        ),
      )}
    </div>
  );
}
