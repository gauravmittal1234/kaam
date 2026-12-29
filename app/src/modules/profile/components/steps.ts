import type { Reading } from '../checks';
import { foldForMatch } from '../draft';
import { period, when } from './review';
import type { About, Job, School, Skill } from './use-profile-draft';

/** The doubtful lines of a draft as steps, one at a time, and the resume's own lines beside them. */

export interface Step {
  key: string;
  kind: 'fact' | 'line' | 'job' | 'school' | 'skills';
  /** "We read … as" */
  what: string;
  /** What we made of it. */
  said: string;
  /** Dates and places, under it. */
  more?: string;
  /** What answering it settles. */
  refs: string[];
  /** The job or school it is, or the job it stands in. */
  entry?: string;
  /** Lines that go with a job when it is left out. */
  under?: number;
}

const FACT = {
  fullName: 'your name',
  headline: 'your headline',
  location: 'your city',
  summary: 'your summary',
} as const;

/** Every step there is, answered or not, in the order of the resume. */
export function listSteps(
  draft: { about: About; jobs: Job[]; schools: School[]; skills: Skill[] },
  read: Reading,
): Step[] {
  const isLost = (ref: string | null): ref is string => ref !== null && read.sources[ref] === null;
  const steps: Step[] = [];
  for (const name of ['fullName', 'headline', 'location', 'summary'] as const) {
    const said = draft.about[name].trim() || String(read.input[name] ?? '');
    if (isLost(name) && said)
      steps.push({ key: name, kind: 'fact', what: FACT[name], said, refs: [name] });
  }
  for (const job of draft.jobs) {
    const name = job.company.trim() || job.title.trim();
    if (isLost(job.ref)) {
      const dates = period(
        when(Number(job.startYear) || null, Number(job.startMonth) || null),
        when(Number(job.endYear) || null, Number(job.endMonth) || null),
        job.isCurrent,
      );
      steps.push({
        key: job.ref,
        kind: 'job',
        what: 'a job',
        said: [job.title, job.company].filter(Boolean).join(' at '),
        more: [dates, job.location].filter(Boolean).join(' · '),
        refs: [job.ref],
        entry: job.uid,
        under: job.highlights.length,
      });
    }
    for (const line of job.highlights) {
      if (!isLost(line.ref)) continue;
      steps.push({
        key: line.ref,
        kind: 'line',
        what: name ? `a line about ${name}` : 'a line of a job',
        said: line.text,
        refs: [line.ref],
        entry: job.uid,
      });
    }
  }
  for (const school of draft.schools) {
    if (!isLost(school.ref)) continue;
    steps.push({
      key: school.ref,
      kind: 'school',
      what: 'your education',
      said: school.institution,
      more: [
        [school.degree, school.fieldOfStudy].filter(Boolean).join(', '),
        period(school.startYear || null, school.endYear || null, false),
      ]
        .filter(Boolean)
        .join(' · '),
      refs: [school.ref],
      entry: school.uid,
    });
  }
  const skills = draft.skills.filter((skill) => isLost(skill.ref));
  if (skills.length > 0) {
    steps.push({
      key: 'skills',
      kind: 'skills',
      what: skills.length === 1 ? 'a skill' : 'these skills',
      said: skills.map((skill) => skill.name).join(', '),
      refs: skills.map((skill) => skill.ref as string),
    });
  }
  return steps;
}

/** The lines of the resume that these quotes were read from. */
export function linesWith(lines: string[], quotes: string[]): Set<number> {
  const wanted = quotes
    .map((quote) => foldForMatch(quote).replace(/[\s.,;:!?]+$/, ''))
    .filter(Boolean);
  const found = new Set<number>();
  lines.forEach((line, at) => {
    const folded = foldForMatch(line);
    if (folded.length < 3) return;
    if (wanted.some((quote) => folded.includes(quote) || quote.includes(folded))) found.add(at);
  });
  return found;
}

const wordsOf = (text: string) =>
  new Set((foldForMatch(text).match(/[\p{L}\p{N}]+/gu) ?? []).filter((word) => word.length > 2));

/** The line that shares most words with what we read. Null when none comes near it. */
export function closestLine(lines: string[], said: string): number | null {
  const words = wordsOf(said);
  if (words.size === 0) return null;
  let best: { at: number; share: number } | null = null;
  lines.forEach((line, at) => {
    const own = wordsOf(line);
    const shared = [...words].filter((word) => own.has(word)).length;
    const share = shared / words.size;
    if ((shared >= 2 || shared === words.size) && share >= 0.4 && share > (best?.share ?? 0))
      best = { at, share };
  });
  return (best as { at: number } | null)?.at ?? null;
}
