import { skillsAsked } from '@/modules/company-pages';
import type { PageJob } from './snapshot';

/** What a set of open jobs adds up to. Counting only: every number can be checked in the list. */

const DAY = 86_400_000;
const WEEK = 7 * DAY;

export interface Count {
  name: string;
  count: number;
}

/** Years asked for: the least the posting gives, 0 where freshers may apply. */
export const YEARS = [
  { slug: '0-2', name: 'Up to 2 years', from: 0, to: 2 },
  { slug: '3-5', name: '3 to 5 years', from: 3, to: 5 },
  { slug: '6-9', name: '6 to 9 years', from: 6, to: 9 },
  { slug: '10', name: '10 years or more', from: 10, to: 99 },
] as const;
export const yearsBand = (years: number | null): (typeof YEARS)[number] | null =>
  years === null ? null : (YEARS.find((band) => years >= band.from && years <= band.to) ?? null);

/** Fewer than this named in the postings, and a table of skills says nothing. */
const LEAST_WITH_SKILLS = 8;
/** Fewer closed jobs than this, and a usual time to close would be a guess. */
export const LEAST_CLOSED = 10;

export interface JobFacts {
  jobs: number;
  companies: (Count & { id: number })[];
  cities: Count[];
  kinds: Count[];
  /** Opened in the last seven days, and in the seven before them. */
  thisWeek: number;
  weekBefore: number;
  years: { bands: Count[]; said: number; median: number | null };
  skills: { top: Count[]; named: number };
  payStated: number;
  remote: number;
  /** Half of the jobs that are open now have been open for longer than this, in days. */
  openFor: number | null;
  /** The usual number of days from opening to closing, once enough have closed. */
  closesAfter: { days: number; of: number } | null;
  oldest: number | null;
}

export function median(numbers: number[]): number | null {
  if (numbers.length === 0) return null;
  const sorted = [...numbers].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

export function countBy(values: string[]): Count[] {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export function factsOf(open: PageJob[], closed: PageJob[], now: number): JobFacts {
  const names = new Map(open.map((job) => [job.companyId, job.companyName]));
  const ages = open.map((job) => Math.max(0, now - job.openedAt) / DAY);
  const said = open.flatMap((job) => (job.yearsMin === null ? [] : [job.yearsMin]));
  const withSkills = open.filter((job) => job.skills.length > 0);
  // A closing nobody saw the start of says nothing about how long the job was open.
  const lasted = closed.map((job) => (job.closedAt! - job.openedAt) / DAY).filter((d) => d >= 0);
  const openFor = median(ages);
  return {
    jobs: open.length,
    companies: countBy(open.map((job) => String(job.companyId)))
      .map(({ name, count }) => ({ id: Number(name), name: names.get(Number(name))!, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    cities: countBy(open.flatMap((job) => job.cities)),
    kinds: countBy(open.flatMap((job) => (job.kind ? [job.kind] : []))),
    thisWeek: open.filter((job) => now - job.openedAt < WEEK).length,
    weekBefore: open.filter((job) => {
      const age = now - job.openedAt;
      return age >= WEEK && age < 2 * WEEK;
    }).length,
    years: {
      bands: YEARS.map((band) => ({
        name: band.name,
        count: said.filter((years) => yearsBand(years) === band).length,
      })),
      said: said.length,
      median: median(said),
    },
    skills: {
      top:
        withSkills.length >= LEAST_WITH_SKILLS
          ? skillsAsked(withSkills as never).map(({ skill, count }) => ({ name: skill, count }))
          : [],
      named: withSkills.length,
    },
    payStated: open.filter((job) => job.isPayStated).length,
    remote: open.filter((job) => job.isRemote).length,
    openFor: openFor === null ? null : Math.round(openFor),
    closesAfter:
      lasted.length >= LEAST_CLOSED
        ? { days: Math.round(median(lasted)!), of: lasted.length }
        : null,
    oldest: open.length ? Math.min(...open.map((job) => job.openedAt)) : null,
  };
}

export interface OpenedWeek {
  /** Its first moment, in milliseconds. */
  from: number;
  jobs: PageJob[];
}

/**
 * Every open job by the seven days it opened in, the oldest first. The last seven end now, so
 * that they hold the same jobs as `thisWeek`. What came earlier stands apart.
 */
export function openedByWeek(
  open: PageJob[],
  now: number,
  count: number,
): { weeks: OpenedWeek[]; before: PageJob[] } {
  const weeks = Array.from({ length: count }, (_, index): OpenedWeek => ({
    from: now - (count - index) * WEEK,
    jobs: [],
  }));
  const before: PageJob[] = [];
  for (const job of open) {
    const index = count - 1 - Math.max(0, Math.floor((now - job.openedAt) / WEEK));
    (index < 0 ? before : weeks[index]!.jobs).push(job);
  }
  return { weeks, before };
}
