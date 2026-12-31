import { placesTest } from './places';
import {
  levelOf,
  scoreRole,
  type ScoreInput,
  type SkillReading,
  type YearsAsked,
} from '@/modules/matching';
import { byWeek, type Week } from '@/modules/company-pages';
import { plainTitle, type CatalogueJob } from '@/modules/job-search';
import { MIN_COMPANIES, MIN_POSTINGS } from '@/modules/pay';
import type { ConfirmedProfile, Preferences } from '@/modules/profile';

/** What the open jobs add up to for one person's wishes. The same rules as matching; no AI. */

/** From this score a job is called a strong fit everywhere on Rolish. */
export const STRONG = 80;

export interface Posting {
  job: CatalogueJob;
  role: ScoreInput['role'];
  reading: SkillReading;
  asks: YearsAsked | null;
}

export interface Wishes {
  preferences: Preferences;
  skills: string[];
  /** Of work, as the matches count them. */
  years: number | null;
  minimumPayInr: number | null;
}

export const score = (
  { job, role, reading, asks }: Posting,
  { preferences, skills, years, minimumPayInr }: Wishes,
) =>
  scoreRole({
    profile: { skills, years },
    preferences,
    minimumPayInr,
    role,
    reading,
    asks,
    company: { industry: job.industry, fundingStage: job.fundingStage, sizeBand: job.sizeBand },
  });

// --- years ----------------------------------------------------------------------------------

/** Whole years somebody has worked, months that overlap counted once. Null: no dates are known. */
export function yearsWorked(
  experience: Pick<
    ConfirmedProfile['experience'][number],
    'startYear' | 'startMonth' | 'endYear' | 'endMonth' | 'isCurrent'
  >[],
  now: Date,
): number | null {
  const present = now.getUTCFullYear() * 12 + now.getUTCMonth();
  const spells = experience
    .flatMap((job) => {
      if (job.startYear === null) return [];
      const from = job.startYear * 12 + ((job.startMonth ?? 1) - 1);
      const to = job.isCurrent
        ? present
        : job.endYear === null
          ? null
          : job.endYear * 12 + ((job.endMonth ?? 1) - 1);
      return to === null || to < from ? [] : [{ from, to: Math.min(to, present) }];
    })
    .sort((a, b) => a.from - b.from);
  if (spells.length === 0) return null;
  let months = 0;
  let until = -Infinity;
  for (const { from, to } of spells) {
    months += Math.max(0, to - Math.max(from, until));
    until = Math.max(until, to);
  }
  return Math.floor(months / 12);
}

export interface YearsSplit {
  /** Ask for no more than these years. */
  within: number;
  more: number;
  unsaid: number;
}
export const splitYears = (jobs: CatalogueJob[], years: number): YearsSplit => ({
  within: jobs.filter((job) => job.yearsMin !== null && job.yearsMin <= years).length,
  more: jobs.filter((job) => job.yearsMin !== null && job.yearsMin > years).length,
  unsaid: jobs.filter((job) => job.yearsMin === null).length,
});

// --- pay ------------------------------------------------------------------------------------

export interface PayPoint {
  id: number;
  title: string;
  company: string;
  low: number;
  top: number;
}
export interface PaySpread {
  points: PayPoint[];
  companies: number;
  /** The middle posting, and between which the middle half lies: of the middles of each range. */
  median: number;
  lowerMid: number;
  upperMid: number;
  from: number;
  to: number;
}
export type PayFound =
  { isEnough: true; spread: PaySpread } | { isEnough: false; postings: number; companies: number };

export const middleOf = (point: { low: number; top: number }) => (point.low + point.top) / 2;

/** The value a share of the way through sorted numbers, between two where it falls between. */
export function quantile(sorted: number[], share: number): number {
  const at = (sorted.length - 1) * share;
  const low = sorted[Math.floor(at)] ?? 0;
  const high = sorted[Math.ceil(at)] ?? low;
  return low + (high - low) * (at - Math.floor(at));
}

/** One of each job a company posts several times, and only pay stated so that it is a year's. */
export function paySpread(jobs: CatalogueJob[]): PayFound {
  const seen = new Set<string>();
  const paid = [...jobs]
    .sort((a, b) => (b.postedAt ?? b.firstSeenAt) - (a.postedAt ?? a.firstSeenAt))
    .filter((job) => {
      if (job.payTopInr === null) return false;
      const key = `${job.companyId}|${plainTitle(job.title).toLowerCase()}|${job.payLowInr}|${job.payTopInr}`;
      return seen.has(key) ? false : Boolean(seen.add(key));
    });
  const companies = new Set(paid.map((job) => job.companyId)).size;
  if (paid.length < MIN_POSTINGS || companies < MIN_COMPANIES)
    return { isEnough: false, postings: paid.length, companies };
  const points = paid.map((job) => ({
    id: job.id,
    title: job.title,
    company: job.companyName,
    low: job.payLowInr ?? job.payTopInr!,
    top: job.payTopInr!,
  }));
  const middles = points.map(middleOf).sort((a, b) => a - b);
  const dates = paid.map((job) => job.postedAt ?? job.firstSeenAt);
  return {
    isEnough: true,
    spread: {
      points: points.sort((a, b) => middleOf(a) - middleOf(b) || a.id - b.id),
      companies,
      median: quantile(middles, 0.5),
      lowerMid: quantile(middles, 0.25),
      upperMid: quantile(middles, 0.75),
      from: Math.min(...dates),
      to: Math.max(...dates),
    },
  };
}

/** Of the level they asked for; `isWide`: or one above or below it. */
export function isAtLevel(job: CatalogueJob, titles: string[], isWide: boolean): boolean {
  return titles.some((title) => Math.abs(levelOf(title) - job.level) <= (isWide ? 1 : 0));
}

// --- skills ---------------------------------------------------------------------------------

export interface SkillDemand {
  skill: string;
  /** Jobs like theirs that name it. */
  asked: number;
  isOwn: boolean;
}
export interface SkillGain extends SkillDemand {
  /** Jobs that become a strong fit with it. */
  opens: number;
  /** Jobs whose fit goes up, those included. */
  raises: number;
  /** Jobs that ask for it, the ones it changes most first. */
  jobs: { id: number; title: string; company: string; before: number; after: number }[];
}

const GAIN_JOBS = 5;

/** What each job like theirs names, with the ones they have marked. */
export function skillDemand(postings: Posting[]): SkillDemand[] {
  const counts = new Map<string, SkillDemand>();
  const add = (skill: string, isOwn: boolean) => {
    const key = skill.toLowerCase();
    const seen = counts.get(key);
    if (seen) seen.asked += 1;
    else counts.set(key, { skill, asked: 1, isOwn });
  };
  for (const { reading } of postings) {
    for (const skill of new Set(reading.found)) add(skill, true);
    for (const skill of new Set(reading.lacking)) add(skill, false);
  }
  return [...counts.values()].sort((a, b) => b.asked - a.asked || a.skill.localeCompare(b.skill));
}

/**
 * What one more skill would change: every job like theirs is scored again as if it were in the
 * profile. Nothing is estimated. With four skills or more only jobs that name it can
 * change; with fewer, a job that does not name it can also lose, and that is taken off.
 */
export function gainOf(
  demand: SkillDemand,
  scored: { posting: Posting; score: number }[],
  wishes: Wishes,
): SkillGain {
  const { skill } = demand;
  const withIt: Wishes = { ...wishes, skills: [...wishes.skills, skill] };
  let opens = 0;
  let raises = 0;
  const jobs: SkillGain['jobs'] = [];
  for (const { posting, score: before } of scored) {
    if (!posting.reading.lacking.includes(skill)) {
      if (wishes.skills.length < 4 && before >= STRONG && score(posting, withIt).score < STRONG)
        opens -= 1;
      continue;
    }
    const after = score(
      {
        ...posting,
        reading: {
          found: [...posting.reading.found, skill],
          lacking: posting.reading.lacking.filter((each) => each !== skill),
        },
      },
      withIt,
    ).score;
    if (after > before) raises += 1;
    if (before < STRONG && after >= STRONG) opens += 1;
    jobs.push({
      id: posting.job.id,
      title: posting.job.title,
      company: posting.job.companyName,
      before,
      after,
    });
  }
  const isOpened = (job: { before: number; after: number }) =>
    Number(job.before < STRONG && job.after >= STRONG);
  return {
    ...demand,
    opens: Math.max(0, opens),
    raises,
    jobs: jobs
      .sort(
        (a, b) =>
          isOpened(b) - isOpened(a) ||
          b.after - b.before - (a.after - a.before) ||
          b.after - a.after,
      )
      .slice(0, GAIN_JOBS),
  };
}

// --- time and place -------------------------------------------------------------------------

/** Jobs of these kinds of work in these places, opened week by week, closed ones too. */
export function trendOf(
  jobs: CatalogueJob[],
  families: Set<string>,
  preferences: Preferences,
  now: Date,
  weeks: number,
): Week[] {
  const isThere = placesTest(preferences.locations);
  return byWeek(
    jobs.filter(
      (job) =>
        job.family !== null &&
        families.has(job.family) &&
        (isThere(job) || (preferences.isOpenToRemote && job.remote !== null)),
    ),
    now,
    weeks,
  );
}
