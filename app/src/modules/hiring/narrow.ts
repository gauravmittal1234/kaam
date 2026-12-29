import { noticeText, type SharedFacts } from '@/lib/shared-facts';

/**
 * Narrowing and ordering the people who applied to one company. It works on what each of them
 * sent and nothing else. The choices are in the address, so a list can be kept or passed on. The
 * words of a search are not: they can be somebody's name.
 * Safe to import from client components.
 */

export const APPLICANT_SORTS = ['waiting', 'newest', 'years'] as const;
export type ApplicantSort = (typeof APPLICANT_SORTS)[number];

export interface Narrowing {
  sort: ApplicantSort;
  /** Words from their name, idea, current work or resume. */
  words: string;
  /** At least this many years, by the dates on the resume they sent. */
  minYears: number | null;
  /** In lower case. Only people who shared it can match. */
  city: string | null;
  /** At most this many days, of those who shared it. */
  maxNotice: number | null;
}

export const NOT_NARROWED: Narrowing = {
  sort: 'waiting',
  words: '',
  minYears: null,
  city: null,
  maxNotice: null,
};

/** With fewer people than this, reading them all is quicker than choosing. */
export const NARROW_FROM = 6;
const WORDS_LIMIT = 80;
const YEARS = [2, 4, 6, 8, 10, 15];
const NOTICE = [0, 15, 30, 45, 60, 90];

const whole = (raw: string | undefined, max: number) =>
  raw && /^\d{1,3}$/.test(raw) && Number(raw) <= max ? Number(raw) : null;

export const searchWords = (typed: string) =>
  typed
    .replace(/[\s\u0000-\u001f]+/g, ' ')
    .trim()
    .slice(0, WORDS_LIMIT);

export function narrowingFrom(query: Record<string, string | undefined>, words = ''): Narrowing {
  return {
    sort: APPLICANT_SORTS.find((sort) => sort === query.sort) ?? 'waiting',
    words: searchWords(words),
    minYears: whole(query.years, 60) || null,
    city: query.city?.trim().toLowerCase().slice(0, 80) || null,
    maxNotice: whole(query.notice, 365),
  };
}

/** The part of the address that holds it: never the words, and nothing for what is as usual. */
export function narrowingQuery({ sort, minYears, city, maxNotice }: Narrowing) {
  return Object.entries({
    years: minYears === null ? '' : String(minYears),
    city: city ?? '',
    notice: maxNotice === null ? '' : String(maxNotice),
    sort: sort === 'waiting' ? '' : sort,
  }).filter(([, value]) => value !== '');
}

/** Somebody may be left out. An order leaves out nobody. */
export const isNarrowed = ({ words, minYears, city, maxNotice }: Narrowing) =>
  words !== '' || minYears !== null || city !== null || maxNotice !== null;

interface Person {
  background: { years: number | null };
  shared: SharedFacts;
  receivedAt: Date;
}

/** Everything but the words, which the database looks for. */
export const fits = (person: Person, { minYears, city, maxNotice }: Narrowing): boolean =>
  (minYears === null || (person.background.years ?? -1) >= minYears) &&
  (city === null || person.shared.city?.toLowerCase() === city) &&
  (maxNotice === null ||
    (person.shared.noticeDays !== null && person.shared.noticeDays <= maxNotice));

/** They arrive with whoever waits first, the newest first in each part. */
export function inOrder<T extends Person>(people: T[], sort: ApplicantSort): T[] {
  if (sort === 'waiting') return people;
  const newest = (a: T, b: T) => b.receivedAt.getTime() - a.receivedAt.getTime();
  if (sort === 'newest') return [...people].sort(newest);
  return [...people].sort(
    (a, b) => (b.background.years ?? -1) - (a.background.years ?? -1) || newest(a, b),
  );
}

export interface Choice {
  value: string;
  label: string;
  count: number;
}
export interface NarrowChoices {
  years: Choice[];
  cities: Choice[];
  notice: Choice[];
}

/** The choices that tell these people apart: one that leaves nobody, or everybody, is not offered. */
export function choicesFor(people: Person[]): NarrowChoices {
  const helps = ({ count }: Choice) => count > 0 && count < people.length;
  const cities = new Map<string, Choice>();
  for (const { shared } of people) {
    if (!shared.city) continue;
    const value = shared.city.toLowerCase();
    const known = cities.get(value);
    if (known) known.count += 1;
    else cities.set(value, { value, label: shared.city, count: 1 });
  }
  const upTo = NOTICE.map((days) => ({
    value: String(days),
    label: days === 0 ? noticeText(0) : `Up to ${days} days`,
    count: people.filter(({ shared }) => shared.noticeDays !== null && shared.noticeDays <= days)
      .length,
  })).filter(helps);
  return {
    years: YEARS.map((years) => ({
      value: String(years),
      label: `${years} years or more`,
      count: people.filter(({ background }) => (background.years ?? -1) >= years).length,
    })).filter(helps),
    cities: [...cities.values()]
      .filter(helps)
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
    // "Up to 60" that finds nobody "Up to 45" does not is the same choice twice.
    notice: upTo.filter((choice, index) => choice.count !== upTo[index - 1]?.count),
  };
}
