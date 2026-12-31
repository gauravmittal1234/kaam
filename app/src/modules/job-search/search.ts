import { sqlPool } from '@/lib/db/tx';
import { termOf } from '@/lib/engagement';
import { otherSearches } from '@/lib/title-words';
import type { OwnScore } from '@/modules/matching';
import { placeNamed, placesLike } from '@/modules/roles';
import { plainWords, yearly, type Catalogue, type CatalogueJob } from './catalogue';
import {
  countryOf,
  floorsIn,
  HOME_CURRENCY,
  MANY,
  POSTED_DAYS,
  UNSAID,
  unitOf,
  YEARS_BANDS,
  type JobFilters,
  type ManyKey,
} from './filters';

/** The search itself: words, filters, how many each choice would leave, and the order. */

export const PAGE_JOBS = 20;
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

export function jobsNamed(jobs: CatalogueJob[], typed: string, most: number): CatalogueJob[] {
  const isNamed = namedBy(typed);
  const found: CatalogueJob[] = [];
  for (const job of jobs) {
    if (isNamed(job)) found.push(job);
    if (found.length === most) break;
  }
  return found;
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
    ? [UNSAID]
    : YEARS_BANDS.filter((band) => years >= band.from && years <= band.to).map(
        (band) => band.value,
      );

/** The choices of each group that this job answers to. */
const VALUES: Record<ManyKey, (job: CatalogueJob) => readonly string[]> = {
  country: (job) => job.countries,
  city: (job) => (job.citiesAbroad.length > 0 ? [...job.cities, ...job.citiesAbroad] : job.cities),
  kind: (job) => [job.family ?? UNSAID],
  work: (job) => [termOf(job) ?? UNSAID],
  level: (job) => [String(job.level)],
  years: (job) => bandOf(job.yearsMin),
  company: (job) => [String(job.companyId)],
  stage: (job) => [job.fundingStage ?? UNSAID],
  size: (job) => [job.sizeBand ?? UNSAID],
  industry: (job) => [job.industry ?? UNSAID],
  skill: (job) => job.skills,
  currency: (job) => (job.pay ? [job.pay.currency] : []),
};

/** The most a job pays a year, in its own currency. Null: it does not say, or not by the year. */
export const yearlyTop = (job: CatalogueJob): number | null =>
  yearly(job.pay, job.engagement, job.pay ? (job.pay.max ?? job.pay.min) : null);

/**
 * The jobs that state pay by the year, counted by currency, in the order "Highest pay" shows
 * them: the chosen currency or rupees, then the others, the most common first. No figure is ever
 * turned into another currency.
 */
export function payOrder(jobs: CatalogueJob[], filters: JobFilters) {
  const counts = new Map<string, number>();
  for (const job of jobs) {
    if (job.pay && yearlyTop(job) !== null)
      counts.set(job.pay.currency, (counts.get(job.pay.currency) ?? 0) + 1);
  }
  const first = filters.currency[0] ?? HOME_CURRENCY;
  return [...counts]
    .map(([currency, count]) => ({ currency, count }))
    .sort(
      (a, b) =>
        Number(b.currency === first) - Number(a.currency === first) ||
        b.count - a.count ||
        a.currency.localeCompare(b.currency),
    );
}

const isPlaceKey = (key: ManyKey) => key === 'city' || key === 'country';

export function searchJobs(
  catalogue: Pick<Catalogue, 'open'>,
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

  const currency = filters.currency[0] ?? HOME_CURRENCY;
  const floors = floorsIn(currency).map((floor) => [floor, floor * unitOf(currency)] as const);
  const least = filters.payFrom === null ? null : filters.payFrom * unitOf(currency);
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
    const pay = job.pay?.currency === currency ? (yearlyTop(job) ?? 0) : 0;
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
    if (least !== null && pay < least) failing.push('payFrom');
    if (filters.posted !== null && age > filters.posted * DAY) failing.push('posted');
    if (filters.isFollowed && !viewer.followed.has(job.companyId)) failing.push('followed');
    if (failing.length > 1) continue;

    const [only] = failing;
    const isFor = (group: Group) => only === undefined || only === group;
    // "Every country" takes the places over, so what they leave out is counted with it.
    if (isFor('where') || only === 'city') add('where', 'all');
    if (isFor('where') && isNear) add('where', 'near');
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
      for (const [floor, amount] of floors)
        if (pay >= amount) add('payFrom', `${currency}-${floor}`);
    if (isFor('posted'))
      for (const days of POSTED_DAYS) if (age <= days * DAY) add('posted', String(days));
    if (isFor('followed') && viewer.followed.has(job.companyId)) add('followed', '1');
    if (only !== undefined) continue;

    if (isNamed) named += 1;
    else mentioned += 1;
    if (isNamed || filters.isDeep) found.push({ job, isNamed });
  }

  // The newest come first already: only jobs of a different rank change places.
  const paid =
    filters.sort === 'pay'
      ? payOrder(
          found.map(({ job }) => job),
          filters,
        ).map((each) => each.currency)
      : [];
  // More than any pay: a whole currency stands above the next.
  const APART = 1e12;
  const payRank = (job: CatalogueJob) => {
    const top = yearlyTop(job);
    return top === null ? 0 : (paid.length - paid.indexOf(job.pay!.currency)) * APART + top;
  };
  const byRank = new Map<number, CatalogueJob[]>();
  for (const { job, isNamed } of found) {
    const own = viewer.scores.get(job.id);
    const rank =
      filters.sort === 'pay'
        ? payRank(job)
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

/** A place as the filters name it. */
export type PlaceFilter = { city: string } | { country: string };

const filterOf = (words: string): PlaceFilter | null => {
  if (words.toLowerCase() === 'india') return { country: 'India' };
  const place = placeNamed(words);
  if (!place) return null;
  if (!place.abroad) return { city: place.name };
  return place.abroad.kind === 'country' ? { country: place.name } : { city: place.abroad.as };
};
const isIn = (job: CatalogueJob, place: PlaceFilter) =>
  'city' in place ? VALUES.city(job).includes(place.city) : job.countries.includes(place.country);

/** Cities as an address names them, "London", under the names the filters know. */
export function withKnownPlaces<Filters extends JobFilters>(filters: Filters): Filters {
  if (filters.city.every((city) => city.includes(', '))) return filters;
  const city = new Set<string>();
  const country = new Set(filters.country);
  for (const written of filters.city) {
    const place = written.includes(', ') ? null : filterOf(written);
    if (place && 'country' in place) country.add(place.country);
    else city.add(place?.city ?? written);
  }
  return { ...filters, city: [...city], country: [...country] };
}

/**
 * A place among the words that were typed: all of them, "London", or the last ones, "sales
 * manager in Dubai". Only where there is an open job, so that a word is never lost. One in India
 * after other words stays a word: the search finds it by those already.
 */
export function placeInWords(
  q: string,
  jobs: CatalogueJob[],
): { q: string; place: PlaceFilter } | null {
  const words = q.trim().split(/\s+/).filter(Boolean);
  for (let from = 0; from < words.length; from += 1) {
    if (words.length - from > 4) continue;
    const place = filterOf(words.slice(from).join(' '));
    if (!place) continue;
    const before = words.slice(0, from);
    if (before.length > 0) {
      const isAbroad = 'country' in place ? place.country !== 'India' : place.city.includes(', ');
      if (!isAbroad) return null;
      if (/^(?:in|at|near)$/i.test(before.at(-1)!)) before.pop();
      // "Proof reading" is work, not a town.
      else if (words[from]!.toLowerCase() === 'reading') return null;
    }
    return jobs.some((job) => isIn(job, place)) ? { q: before.join(' '), place } : null;
  }
  return null;
}

export interface Suggestion {
  kind: 'title' | 'company' | 'skill' | 'place';
  label: string;
  count: number;
  /** Of a place: the filter it stands for. */
  place?: PlaceFilter;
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
  const named = filterOf(typed.trim());
  const place = named ?? filterOf(placesLike(typed, 1)[0]?.name ?? '');
  const there = place ? jobs.filter((job) => isIn(job, place)).length : 0;
  const places: Suggestion[] =
    place && there > 0
      ? [
          {
            kind: 'place' as const,
            label: 'city' in place ? place.city : place.country,
            count: there,
            place,
          },
        ]
      : [];
  return [
    ...(named ? places : []),
    ...order([...titles.values()])
      .slice(0, SUGGESTED.title)
      .map((row) => ({ kind: 'title' as const, ...row })),
    ...order([...companies].map(([companyId, row]) => ({ companyId, ...row })))
      .slice(0, SUGGESTED.company)
      .map((row) => ({ kind: 'company' as const, ...row })),
    ...order([...skills].map(([label, count]) => ({ label, count })))
      .slice(0, SUGGESTED.skill)
      .map((row) => ({ kind: 'skill' as const, ...row })),
    ...(named ? [] : places),
  ];
}
