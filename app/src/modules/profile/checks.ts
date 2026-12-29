import type { ProfileData, ProfileInput } from './types';

/**
 * What a person still has to check in a profile read from their resume, and what is left out of
 * it. The screen and the server use the same rules, and the server has the last word: a line that
 * was not found in the resume is saved only when the person said it is right, or wrote it anew.
 * Safe to import from client components.
 */

export type CheckAnswer = 'right' | 'out';
/** By the ref of the line, or the name of one of the four facts at the top. */
export type CheckAnswers = Record<string, CheckAnswer>;

/** What was read, before anybody touched it. A source of null: not found in the resume's words. */
export interface Reading {
  input: ProfileInput;
  sources: Record<string, string | null>;
}

export const TOP_FACTS = ['fullName', 'headline', 'location', 'summary'] as const;
export type TopFact = (typeof TOP_FACTS)[number];
/** A profile cannot be without it: it can be confirmed or changed, never left out. */
export const isNeeded = (ref: string): boolean => ref === 'fullName';

const same = (a: unknown, b: unknown) => flat(a) === flat(b);
const flat = (value: unknown) =>
  value === null || value === undefined || value === false ? '' : String(value).trim();

const FACTS = {
  job: [
    'company',
    'title',
    'location',
    'startYear',
    'startMonth',
    'endYear',
    'endMonth',
    'isCurrent',
  ],
  line: ['text'],
  school: ['institution', 'degree', 'fieldOfStudy', 'startYear', 'endYear'],
  skill: ['name'],
} as const;

/** Every line that was read, by its ref, as text to compare with. */
function readLines({ input }: Reading): Map<string, string> {
  const lines = new Map<string, string>();
  for (const job of input.experience ?? []) {
    if (job.ref) lines.set(job.ref, sign('job', job));
    for (const line of job.highlights ?? []) if (line.ref) lines.set(line.ref, sign('line', line));
  }
  for (const school of input.education ?? [])
    if (school.ref) lines.set(school.ref, sign('school', school));
  for (const skill of input.skills ?? []) if (skill.ref) lines.set(skill.ref, sign('skill', skill));
  return lines;
}

const sign = (kind: keyof typeof FACTS, item: object) =>
  JSON.stringify([
    kind,
    ...FACTS[kind].map((name) => flat((item as Record<string, unknown>)[name])),
  ]);

/** The lines that nobody has checked yet: not found in the resume, not answered, not rewritten. */
export function uncheckedIn(now: ProfileInput, read: Reading, answers: CheckAnswers): string[] {
  const lines = readLines(read);
  const open: string[] = [];
  const look = (kind: keyof typeof FACTS, item: { ref?: string | null }) => {
    const { ref } = item;
    if (!ref || read.sources[ref] !== null || answers[ref]) return;
    if (lines.get(ref) === sign(kind, item)) open.push(ref);
  };
  for (const name of TOP_FACTS) {
    const isAnswered = answers[name] === 'right' || (answers[name] === 'out' && !isNeeded(name));
    if (read.sources[name] === null && !isAnswered && flat(now[name]))
      if (same(now[name], read.input[name])) open.push(name);
  }
  for (const job of now.experience ?? []) {
    if (job.ref && answers[job.ref] === 'out') continue;
    look('job', job);
    for (const line of job.highlights ?? []) look('line', line);
  }
  for (const school of now.education ?? []) look('school', school);
  for (const skill of now.skills ?? []) look('skill', skill);
  return open;
}

/** The profile without the lines the person left out. A job goes with everything under it. */
export function withoutLines(
  data: ProfileData,
  read: Reading,
  out: ReadonlySet<string>,
): ProfileData {
  const isKept = ({ ref }: { ref?: string | null }) => !ref || !out.has(ref);
  const top = (name: Exclude<TopFact, 'fullName'>) =>
    out.has(name) && same(data[name], read.input[name]) ? null : data[name];
  return {
    ...data,
    headline: top('headline'),
    location: top('location'),
    summary: top('summary'),
    experience: data.experience
      .filter(isKept)
      .map((job) => ({ ...job, highlights: job.highlights.filter(isKept) })),
    education: data.education.filter(isKept),
    skills: data.skills.filter(isKept),
  };
}
