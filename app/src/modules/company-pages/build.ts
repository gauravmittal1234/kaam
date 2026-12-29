import type { CatalogueJob } from '@/modules/job-search';
import { FAMILY_LABEL } from '@/modules/job-search/filters';

/** What the open jobs of a company add up to. Arithmetic over the catalogue, nothing else. */

const WEEK = 7 * 86_400_000;
/** India is five and a half hours ahead of UTC all year. */
const INDIA = 5.5 * 3_600_000;
/** The 1st of January 1970 was a Thursday: the Monday of that week is three days before it. */
const MONDAY = 3 * 86_400_000;

/** Monday 00:00 in India of the week this moment is in. */
export const mondayOf = (at: number): number =>
  Math.floor((at + INDIA + MONDAY) / WEEK) * WEEK - MONDAY - INDIA;

export interface Week {
  /** Its Monday, in milliseconds. */
  from: number;
  opened: number;
  /** Of those, still open. */
  stillOpen: number;
}

/** When a job was opened: the date its board gives, or the first time Rolish saw it. */
export const openedAt = (job: CatalogueJob): number => job.postedAt ?? job.firstSeenAt;

/** Jobs opened in each of the last weeks, the oldest first, the week that is running last. */
export function byWeek(jobs: CatalogueJob[], now: Date, count: number): Week[] {
  const last = mondayOf(now.getTime());
  const weeks: Week[] = Array.from({ length: count }, (_, index) => ({
    from: last - (count - 1 - index) * WEEK,
    opened: 0,
    stillOpen: 0,
  }));
  for (const job of jobs) {
    const week = weeks[count - 1 - Math.round((last - mondayOf(openedAt(job))) / WEEK)];
    if (!week) continue;
    week.opened += 1;
    if (job.closedAt === null) week.stillOpen += 1;
  }
  return weeks;
}

export interface Team {
  name: string;
  jobs: CatalogueJob[];
  fits: number;
}

/**
 * Open jobs by team: as the company names its teams, or by the kind of work where it names
 * none. The team with most that fits comes first, and in it the best fit.
 */
export function byTeam(jobs: CatalogueJob[], fitOf: (job: CatalogueJob) => number | null): Team[] {
  const teams = new Map<string, Team>();
  for (const job of jobs) {
    const name = job.department ?? FAMILY_LABEL[job.family ?? ''] ?? 'Other';
    const team = teams.get(name) ?? { name, jobs: [], fits: 0 };
    team.jobs.push(job);
    if (fitOf(job) !== null) team.fits += 1;
    teams.set(name, team);
  }
  const rank = (job: CatalogueJob) => fitOf(job) ?? -1;
  for (const team of teams.values())
    team.jobs.sort((a, b) => rank(b) - rank(a) || openedAt(b) - openedAt(a));
  return [...teams.values()].sort(
    (a, b) =>
      b.fits - a.fits ||
      Number(a.name === 'Other') - Number(b.name === 'Other') ||
      b.jobs.length - a.jobs.length ||
      a.name.localeCompare(b.name),
  );
}

export interface PaySeen {
  jobs: { id: number; title: string; low: number; top: number; at: number }[];
  low: number;
  top: number;
  from: number;
  to: number;
}

/** What its own postings state, in rupees a year. Null: none of them does. */
export function paySeen(jobs: CatalogueJob[]): PaySeen | null {
  const stated = jobs.flatMap((job) =>
    job.payTopInr === null
      ? []
      : [
          {
            id: job.id,
            title: job.title,
            low: job.payLowInr ?? job.payTopInr,
            top: job.payTopInr,
            at: openedAt(job),
          },
        ],
  );
  if (stated.length === 0) return null;
  return {
    jobs: stated.sort((a, b) => b.top - a.top || b.low - a.low || a.id - b.id),
    low: Math.min(...stated.map((job) => job.low)),
    top: Math.max(...stated.map((job) => job.top)),
    from: Math.min(...stated.map((job) => job.at)),
    to: Math.max(...stated.map((job) => job.at)),
  };
}

/** The skills the postings name, the most asked for first. */
export function skillsAsked(jobs: CatalogueJob[]): { skill: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const job of jobs)
    for (const skill of job.skills) counts.set(skill, (counts.get(skill) ?? 0) + 1);
  return [...counts]
    .map(([skill, count]) => ({ skill, count }))
    .sort((a, b) => b.count - a.count || a.skill.localeCompare(b.skill));
}

/** Said of the job or the hiring, not of what the company does. */
const IS_HIRING =
  /\b(looking for|hiring|seeking|recruiting|join (us|our)|equal opportunity|this role|candidates?|applicants?)\b/i;
const SENTENCE = /[^.!?]+[.!?]+(?=\s|$)/g;
const MOST_LETTERS = 260;

/**
 * What a company says it does, in the words of its own posting: the sentences under "About us",
 * or the first one that says "Tidewater is…". Null when the posting does not say.
 */
export function ownWords(
  name: string,
  sections: { title: string | null; text: string }[],
): string | null {
  const plain = name.replace(/\s*\(.*\)$/, '').trim();
  const escaped = plain.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const isAbout = new RegExp(
    `^(about (us|the company|${escaped})|who we are|our (company|story))\\b`,
    'i',
  );
  const says = new RegExp(
    `^(at )?${escaped}('s|’s)? ?(is|are|builds?|makes?|helps?|runs?|provides?|offers?|sells?|, )`,
    'i',
  );
  const sentences = (text: string) =>
    (text.replace(/\s+/g, ' ').match(SENTENCE) ?? [])
      .map((one) => one.trim())
      .filter((one) => !IS_HIRING.test(one));
  const about = sections.find((section) => section.title && isAbout.test(section.title.trim()));
  const found = about
    ? sentences(about.text)
    : sections
        .flatMap((section) => sentences(section.text))
        .filter((sentence) => says.test(sentence))
        .slice(0, 1);
  let words = '';
  for (const sentence of found) {
    if (words && words.length + sentence.length > MOST_LETTERS) break;
    words = words ? `${words} ${sentence}` : sentence;
    if (words.length > MOST_LETTERS) return null;
  }
  return words.length >= 24 ? words : null;
}
