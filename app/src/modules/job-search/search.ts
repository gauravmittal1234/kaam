import { sqlPool } from '@/lib/db/tx';
import { otherSearches } from '@/lib/title-words';
import type { OwnScore } from '@/modules/matching';
import { plainWords, type Catalogue, type CatalogueJob } from './catalogue';
import {
  MANY,
  PAY_FLOORS,
  POSTED_DAYS,
  YEARS_BANDS,
  type JobFilters,
  type ManyKey,
} from './filters';

/** The search itself: words, filters, how many each choice would leave, and the order. */

export const PAGE_JOBS = 20;
const LAKH = 100_000;
const DAY = 86_400_000;

/** What a person's own page adds to the same jobs. */
export interface Viewer {
  scores: Map<number, OwnScore>;
  followed: Set<number>;
}
export const NOBODY: Viewer = { scores: new Map(), followed: new Set() };

type Group = ManyKey | 'where' | 'remote' | 'isPayStated' | 'payFrom' | 'posted' | 'followed';
/** For each group of filters, how many jobs each choice would show with the others as they are. */
export type Counts = Record<Group, Record<string, number>>;

export interface SearchResult {
  jobs: CatalogueJob[];
  total: number;
  counts: Counts;
  /** With words: jobs whose name has them, and further ones whose posting mentions them. */
  named: number;
  mentioned: number;
}

const isInScope = (job: CatalogueJob) => job.isInIndia || job.remote !== null;

const wordsIn = (q: string) => plainWords(q).trim().split(' ').filter(Boolean);
const hasAll = (job: CatalogueJob, words: string[]) =>
  words.every((word) => job.words.includes(` ${word}`));

/**
 * Every word typed starts a word of the title, the team, the company or the place, or the job
 * goes by another of its names: "telecaller" and "tele sales".
 */
function namedBy(q: string): (job: CatalogueJob) => boolean {
  const ways = [q, ...otherSearches(q)].map(wordsIn);
  return (job) => ways.some((words) => hasAll(job, words));
}

/** Open jobs whose posting has all these words anywhere, in any form of them. */
export async function findInPostings(q: string): Promise<Set<number>> {
  const { rows } = await sqlPool().query<{ id: number }>(
    `SELECT coalesce(duplicate_of_role_id, id) AS id FROM roles
     WHERE closed_at IS NULL AND owner_user_id IS NULL
       AND search_vector @@ plainto_tsquery('english', $1)`,
    [q],
  );
  return new Set(rows.map((row) => row.id));
}

const bandOf = (years: number | null) =>
  years === null
    ? []
    : YEARS_BANDS.filter((band) => years >= band.from && years <= band.to).map(
        (band) => band.value,
      );

/** The choices of each group that this job answers to. */
const VALUES: Record<ManyKey, (job: CatalogueJob) => readonly string[]> = {
  country: (job) => job.countries,
  city: (job) => (job.citiesAbroad.length > 0 ? [...job.cities, ...job.citiesAbroad] : job.cities),
  kind: (job) => (job.family ? [job.family] : []),
  work: (job) => (job.engagement ? [job.engagement] : []),
  level: (job) => [String(job.level)],
  years: (job) => bandOf(job.yearsMin),
  company: (job) => [String(job.companyId)],
  stage: (job) => (job.fundingStage ? [job.fundingStage] : []),
  size: (job) => (job.sizeBand ? [job.sizeBand] : []),
  industry: (job) => (job.industry ? [job.industry] : []),
  skill: (job) => job.skills,
};

const isPlaceKey = (key: ManyKey) => key === 'city' || key === 'country';

/** The country of a city as the filter writes it: "London, United Kingdom", or "Pune". */
export const countryOf = (city: string): string =>
  city.includes(', ') ? city.slice(city.lastIndexOf(', ') + 2) : 'India';

export function searchJobs(
  catalogue: Catalogue,
  filters: JobFilters,
  viewer: Viewer,
  { now, inPostings }: { now: Date; inPostings: Set<number> | null },
): SearchResult {
  const counts = Object.fromEntries(
    [...MANY, 'where', 'remote', 'isPayStated', 'payFrom', 'posted', 'followed'].map((key) => [
      key,
      {},
    ]),
  ) as Counts;
  const add = (group: Group, value: string) => {
    counts[group][value] = (counts[group][value] ?? 0) + 1;
  };
  const found: { job: CatalogueJob; isNamed: boolean }[] = [];
  let named = 0;
  let mentioned = 0;

  const isNamedBy = namedBy(filters.q);
  const wholeCountries = filters.country.filter(
    (country) => !filters.city.some((city) => countryOf(city) === country),
  );
  for (const job of catalogue.open) {
    const isNamed = !filters.q || isNamedBy(job);
    const isMentioned = !isNamed && Boolean(inPostings?.has(job.id));
    if (!isNamed && !isMentioned) continue;

    // Which groups keep it out. One: it counts for that group's other choices. None: it is shown.
    const age = job.postedAt === null ? Infinity : now.getTime() - job.postedAt;
    const pay = job.payTopInr ?? 0;
    const failing: Group[] = [];
    // A city, a country or remote: asked for several, any will do. A country of which cities are
    // chosen too stands for those cities. A place asked for by name is shown wherever it is.
    const cities = VALUES.city(job);
    const isNamedPlace =
      cities.some((city) => filters.city.includes(city)) ||
      job.countries.some((country) => wholeCountries.includes(country));
    const isNear = isNamedPlace || isInScope(job);
    const isPlaced =
      (filters.city.length === 0 && filters.country.length === 0 && !filters.isRemote) ||
      isNamedPlace ||
      (filters.isRemote && job.remote !== null);
    // What another place would show does not depend on where the search is now.
    const isOutside = !filters.isWorld && !isNear;
    if (!isPlaced) failing.push('city');
    else if (isOutside) failing.push('where');
    for (const key of MANY) {
      if (isPlaceKey(key) || filters[key].length === 0) continue;
      const has = VALUES[key](job);
      const passes =
        key === 'skill'
          ? filters.skill.every((skill) => has.includes(skill))
          : has.some((value) => filters[key].includes(value));
      if (!passes) failing.push(key);
    }
    if (filters.isPayStated && !job.pay) failing.push('isPayStated');
    if (filters.payFrom !== null && pay < filters.payFrom * LAKH) failing.push('payFrom');
    if (filters.posted !== null && age > filters.posted * DAY) failing.push('posted');
    if (filters.isFollowed && !viewer.followed.has(job.companyId)) failing.push('followed');
    if (failing.length > 1) continue;

    const [only] = failing;
    const isFor = (group: Group) => only === undefined || only === group;
    if (isFor('where')) {
      add('where', 'all');
      if (isNear) add('where', 'near');
    }
    if (isFor('city') || only === 'where') {
      for (const city of cities) add('city', city);
      for (const country of job.countries) add('country', country);
      if (job.remote !== null) add('remote', '1');
    }
    for (const key of MANY) {
      if (isPlaceKey(key)) continue;
      // All skills asked for are needed: a further one is counted among what is shown.
      if (key === 'skill' ? only === undefined : isFor(key)) {
        for (const value of VALUES[key](job)) add(key, value);
      }
    }
    if (isFor('isPayStated') && job.pay) add('isPayStated', 'stated');
    if (isFor('payFrom'))
      for (const from of PAY_FLOORS) if (pay >= from * LAKH) add('payFrom', String(from));
    if (isFor('posted'))
      for (const days of POSTED_DAYS) if (age <= days * DAY) add('posted', String(days));
    if (isFor('followed') && viewer.followed.has(job.companyId)) add('followed', '1');
    if (only !== undefined) continue;

    if (isNamed) named += 1;
    else mentioned += 1;
    if (isNamed || filters.isDeep) found.push({ job, isNamed });
  }

  // The newest come first already: only jobs of a different rank change places.
  const byRank = new Map<number, CatalogueJob[]>();
  for (const { job, isNamed } of found) {
    const own = viewer.scores.get(job.id);
    const rank =
      filters.sort === 'pay'
        ? (job.payTopInr ?? 0)
        : filters.sort === 'best'
          ? (isNamed ? 1000 : 0) + (own && !own.isOutside ? 200 + own.score : 0)
          : 0;
    const same = byRank.get(rank);
    if (same) same.push(job);
    else byRank.set(rank, [job]);
  }
  const jobs = [...byRank].sort(([a], [b]) => b - a).flatMap(([, same]) => same);
  return { jobs, total: found.length, counts, named, mentioned };
}

/**
 * One search, with what its words find inside postings said beside it. Words that no title, team
 * or company has are looked for in the postings at once, and `isDeep` comes back true.
 */
export async function searchAll(
  catalogue: Catalogue,
  asked: JobFilters,
  viewer: Viewer,
  now: Date,
): Promise<SearchResult & { filters: JobFilters; isWidened: boolean }> {
  if (!asked.q) {
    return {
      ...searchJobs(catalogue, asked, viewer, { now, inPostings: null }),
      filters: asked,
      isWidened: false,
    };
  }
  const inPostings = await findInPostings(asked.q);
  // A first walk only to know how many there are of each.
  const all = searchJobs(catalogue, { ...asked, isDeep: true }, viewer, { now, inPostings });
  const isWidened = !asked.isDeep && all.named === 0 && all.mentioned > 0;
  const isDeep = asked.isDeep || isWidened;
  if (isDeep) return { ...all, filters: { ...asked, isDeep }, isWidened };
  const near = searchJobs(catalogue, asked, viewer, { now, inPostings: null });
  return { ...near, mentioned: all.mentioned, filters: asked, isWidened };
}

export interface Suggestion {
  kind: 'title' | 'company' | 'skill';
  label: string;
  count: number;
  companyId?: number;
}

const SUGGESTED = { title: 5, company: 3, skill: 3 } as const;

/** The name of a job without its team or place: "Senior Product Manager, Checkout" is one. */
export const plainTitle = (title: string): string =>
  title
    .split(/\s[-–—|]\s|,|\(|\/\s/)[0]!
    .replace(/\s+/g, ' ')
    .trim();

/** Titles, companies and skills among the open jobs that begin with what was typed. */
export function suggest(jobs: CatalogueJob[], typed: string): Suggestion[] {
  const wanted = plainWords(typed).trimEnd();
  if (wanted.length < 2) return [];
  const words = wanted.trim().split(' ');
  const has = (text: string) => {
    const plain = plainWords(text);
    return words.every((word) => plain.includes(` ${word}`));
  };
  const titles = new Map<string, { label: string; count: number }>();
  const companies = new Map<number, { label: string; count: number }>();
  const skills = new Map<string, number>();
  const bump = <Key>(map: Map<Key, { label: string; count: number }>, key: Key, label: string) => {
    const seen = map.get(key);
    if (seen) seen.count += 1;
    else map.set(key, { label, count: 1 });
  };
  for (const job of jobs) {
    const title = plainTitle(job.title);
    if (title && has(title)) bump(titles, title.toLowerCase(), title);
    if (has(job.companyName)) bump(companies, job.companyId, job.companyName);
    for (const skill of job.skills) if (has(skill)) skills.set(skill, (skills.get(skill) ?? 0) + 1);
  }
  // What begins with the words comes before what has them further on.
  const order = <Row extends { label: string; count: number }>(rows: Row[]) =>
    rows.sort((a, b) => {
      const starts = (row: Row) => (plainWords(row.label).startsWith(wanted) ? 1 : 0);
      return starts(b) - starts(a) || b.count - a.count || a.label.localeCompare(b.label);
    });
  return [
    ...order([...titles.values()])
      .slice(0, SUGGESTED.title)
      .map((row) => ({ kind: 'title' as const, ...row })),
    ...order([...companies].map(([companyId, row]) => ({ companyId, ...row })))
      .slice(0, SUGGESTED.company)
      .map((row) => ({ kind: 'company' as const, ...row })),
    ...order([...skills].map(([label, count]) => ({ label, count })))
      .slice(0, SUGGESTED.skill)
      .map((row) => ({ kind: 'skill' as const, ...row })),
  ];
}
