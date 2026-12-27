'use client';

import { useEffect, useRef } from 'react';
import type { ProfileDraft } from './use-profile-draft';
import styles from './check.module.css';

/** The refs of a job or a school: itself, and every line under it. */
export const refsOf = (entry: { ref: string | null; highlights?: { ref: string | null }[] }) =>
  [entry.ref, ...(entry.highlights ?? []).map((line) => line.ref)].filter((ref) => ref !== null);

/**
 * The resume's own words, in the order of the profile: every line something was read from.
 * What is looked at on the right is marked here.
 */
export function ResumeLines({ draft, active }: { draft: ProfileDraft; active: string[] }) {
  const sheet = useRef<HTMLDivElement>(null);
  const { sources } = draft;
  const marked = new Set(active.flatMap((ref) => sources[ref] ?? []));
  const first = [...marked][0];
  useEffect(() => {
    const box = sheet.current;
    const line = first ? box?.querySelector<HTMLElement>('[data-on]') : null;
    if (!box || !line) return;
    const isInView =
      line.offsetTop >= box.scrollTop &&
      line.offsetTop + line.offsetHeight <= box.scrollTop + box.clientHeight;
    if (!isInView) box.scrollTo({ top: line.offsetTop - 48, behavior: 'smooth' });
  }, [first]);

  // A line that several things were read from stands once, where it is met first.
  const linesOf = (refs: string[]) => [...new Set(refs.flatMap((ref) => sources[ref] ?? []))];
  const top = linesOf(['fullName', 'headline', 'location', 'summary']);
  const jobs = linesOf(draft.jobs.flatMap(refsOf)).filter((line) => !top.includes(line));
  const parts = [
    { title: null, lines: top },
    { title: 'Experience', lines: jobs },
    { title: 'Education', lines: linesOf(draft.schools.flatMap(refsOf)) },
    { title: 'Skills', lines: linesOf(draft.skills.flatMap(refsOf)) },
  ].filter((part) => part.lines.length > 0);
  return (
    <section className={styles.paper} aria-label="Lines of your resume">
      <p className={styles.paperName}>From your resume, as written</p>
      <div ref={sheet} className={styles.sheet} tabIndex={0} role="group" aria-label="Resume lines">
        {parts.map(({ title, lines }) => (
          <div key={title ?? 'top'}>
            {title ? <b>{title}</b> : null}
            {lines.map((line) => (
              <p key={line} data-on={marked.has(line) || undefined}>
                <span>{line}</span>
              </p>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
