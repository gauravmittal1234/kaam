import { TERM_LABEL, WORK_TERMS, type WorkTerm } from '@/lib/engagement';
import { writeMoney } from '@/lib/rupees';

/**
 * What a search over all open jobs is made of, and how it is written in the address. Safe to
 * import in the browser. It describes jobs and companies; nothing about the person goes in it.
 */

export const FAMILY_LABEL: Record<string, string> = {
  engineering: 'Engineering',
  data: 'Data',
  product: 'Product',
  design: 'Design',
  sales: 'Sales',
  marketing: 'Marketing',
  customer: 'Customer support',
  operations: 'Operations',
  retail: 'Stores and retail',
  hospitality: 'Hotels and restaurants',
  finance: 'Finance',
  people: 'People',
  legal: 'Legal',
};
/** The choice of a group for the jobs that say nothing of it. */
export const UNSAID = 'none';
export const YEARS_BANDS = [
  { value: '0-2', label: 'Up to 2 years', from: 0, to: 2 },
  { value: '3-5', label: '3 to 5 years', from: 3, to: 5 },
  { value: '6-9', label: '6 to 9 years', from: 6, to: 9 },
  { value: '10+', label: '10 years or more', from: 10, to: 99 },
] as const;
/** What pay by the year may reach at least, by currency, in lakh or in thousands. */
const FLOORS: Record<string, readonly number[]> = {
  INR: [3, 5, 10, 20, 30, 50, 80, 100, 150],
  USD: [40, 60, 80, 100, 150, 200, 300],
  EUR: [30, 45, 60, 80, 100, 150],
  GBP: [25, 40, 60, 80, 100, 150],
  CAD: [40, 60, 80, 100, 150, 200],
  AUD: [60, 80, 100, 150, 200],
  SGD: [40, 60, 80, 100, 150, 200],
  AED: [60, 120, 180, 240, 360, 500],
  PLN: [60, 100, 150, 200, 300],
};
/** The currency of a person who has not chosen another. */
export const HOME_CURRENCY = 'INR';
export const PAY_CURRENCIES = Object.keys(FLOORS);
export const floorsIn = (currency: string): readonly number[] => FLOORS[currency] ?? [];
export const unitOf = (currency: string): number => (currency === 'INR' ? 100_000 : 1000);
/** "₹10 lakh", "US$100k". */
export const floorText = (currency: string, floor: number): string => {
  const amount = floor * unitOf(currency);
  return writeMoney({ min: amount, max: amount, currency }).text;
};
const CURRENCY_NAME: Record<string, string> = {
  INR: 'Indian rupees',
  USD: 'US dollars',
  EUR: 'Euros',
  GBP: 'British pounds',
  CAD: 'Canadian dollars',
  AUD: 'Australian dollars',
  SGD: 'Singapore dollars',
  AED: 'UAE dirhams',
  PLN: 'Polish zloty',
  RON: 'Romanian lei',
  NOK: 'Norwegian kroner',
  SEK: 'Swedish kronor',
  HUF: 'Hungarian forints',
};
export const currencyName = (code: string): string => CURRENCY_NAME[code] ?? code;
export const POSTED_DAYS = [1, 3, 7, 14, 30] as const;
export const JOB_SORTS = ['best', 'newest', 'pay'] as const;
export type JobSort = (typeof JOB_SORTS)[number];
export const SORT_LABEL: Record<JobSort, string> = {
  best: 'Best match',
  newest: 'Newest',
  pay: 'Highest pay',
};

/** The country of a city as the filter writes it: "London, United Kingdom", or "Pune". */
export const countryOf = (city: string): string =>
  city.includes(', ') ? city.slice(city.lastIndexOf(', ') + 2) : 'India';

/** The groups that take several choices. A job passes when it has any of them; skills: all. */
export const MANY = [
  'country',
  'city',
  'kind',
  'work',
  'level',
  'years',
  'company',
  'stage',
  'size',
  'industry',
  'skill',
  /** One at most: figures in two currencies are never compared. */
  'currency',
] as const;
export type ManyKey = (typeof MANY)[number];

export type JobFilters = Record<ManyKey, string[]> & {
  q: string;
  /** Look inside the postings too, not only at titles, teams and companies. */
  isDeep: boolean;
  /** Everywhere, not only in India or remote. */
  isWorld: boolean;
  isRemote: boolean;
  /** Only jobs that state pay. */
  isPayStated: boolean;
  /** Top of the pay by the year is at least this, in the units of the chosen currency. */
  payFrom: number | null;
  posted: number | null;
  isFollowed: boolean;
  /** The kept search these filters were opened from. */
  saved: number | null;
  sort: JobSort;
  page: number;
};

export const NO_FILTERS: JobFilters = {
  q: '',
  isDeep: false,
  isWorld: false,
  isRemote: false,
  isPayStated: false,
  payFrom: null,
  posted: null,
  isFollowed: false,
  saved: null,
  sort: 'best',
  page: 1,
  country: [],
  city: [],
  kind: [],
  work: [],
  level: [],
  years: [],
  company: [],
  stage: [],
  size: [],
  industry: [],
  skill: [],
  currency: [],
};

const FLAGS = [
  ['isDeep', 'in', 'post'],
  ['isWorld', 'where', 'all'],
  ['isRemote', 'remote', '1'],
  ['isPayStated', 'pay', 'stated'],
  ['isFollowed', 'followed', '1'],
] as const;

/** "?q=designer&city=Pune&city=Goa", in a fixed order, or "" when nothing is set. */
export function toQuery(filters: JobFilters, change: Partial<JobFilters> = {}): string {
  const all = { ...filters, ...change };
  const query = new URLSearchParams();
  if (all.q) query.set('q', all.q);
  for (const [key, name, value] of FLAGS) if (all[key]) query.set(name, value);
  for (const key of MANY) for (const value of all[key]) query.append(key, value);
  if (all.payFrom !== null) query.set('from', String(all.payFrom));
  if (all.posted !== null) query.set('posted', String(all.posted));
  if (all.sort !== 'best') query.set('sort', all.sort);
  if (all.saved !== null) query.set('saved', String(all.saved));
  if (all.page > 1) query.set('page', String(all.page));
  const text = query.toString();
  return text ? `?${text}` : '';
}

/** Most choices kept of one group, and letters of one choice: the address is typed by anybody. */
const MOST = 100;
const LONGEST = 80;
const numberIn = (value: string | undefined, choices: readonly number[]) =>
  choices.find((each) => String(each) === value) ?? null;

/** Reads the address. What is not understood is left out; nothing in it can fail the page. */
export function readFilters(raw: Record<string, string | string[] | undefined>): JobFilters {
  const many = (name: string) => {
    const value = raw[name];
    const list = Array.isArray(value) ? value : value === undefined ? [] : [value];
    return [...new Set(list.map((each) => each.trim()).filter(Boolean))]
      .filter((each) => each.length <= LONGEST)
      .slice(0, MOST);
  };
  const one = (name: string) => many(name)[0];
  const known = (key: ManyKey, choices: readonly string[]) =>
    many(key).filter((each) => choices.includes(each));
  const page = Number(one('page'));
  const saved = Number(one('saved'));
  const currency = many('currency')
    .filter((code) => /^[A-Z]{3}$/.test(code))
    .slice(0, 1);
  return {
    q: (Array.isArray(raw.q) ? (raw.q[0] ?? '') : (raw.q ?? '')).trim().slice(0, LONGEST),
    isDeep: one('in') === 'post',
    isWorld: one('where') === 'all',
    isRemote: one('remote') === '1',
    isPayStated: one('pay') === 'stated',
    isFollowed: one('followed') === '1',
    payFrom: numberIn(one('from'), floorsIn(currency[0] ?? HOME_CURRENCY)),
    posted: numberIn(one('posted'), POSTED_DAYS),
    saved: Number.isInteger(saved) && saved > 0 && saved < 2 ** 31 ? saved : null,
    sort: JOB_SORTS.find((sort) => sort === one('sort')) ?? 'best',
    page: Number.isInteger(page) && page > 0 && page <= 10_000 ? page : 1,
    country: many('country'),
    city: many('city'),
    kind: known('kind', [...Object.keys(FAMILY_LABEL), UNSAID]),
    work: known('work', [...WORK_TERMS, UNSAID]),
    level: known('level', ['0', '1', '2', '3', '4', '5', '6']),
    years: known('years', [...YEARS_BANDS.map((band) => band.value), UNSAID]),
    company: many('company').filter((id) => /^[1-9]\d{0,8}$/.test(id)),
    stage: many('stage'),
    size: many('size'),
    industry: many('industry'),
    skill: many('skill'),
    currency,
  };
}

export const fromQuery = (query: string): JobFilters => {
  const raw: Record<string, string[]> = {};
  for (const [name, value] of new URLSearchParams(query)) (raw[name] ??= []).push(value);
  return readFilters(raw);
};

/** What a search is about: everything but the order and the page. */
export const searchOf = (filters: JobFilters): string =>
  toQuery(filters, { sort: 'best', page: 1, saved: null });

export interface OnFilter {
  key: string;
  label: string;
  without: Partial<JobFilters>;
}

/** Every filter that is on, as a chip that takes it off again. */
export function filtersOn(
  filters: JobFilters,
  names: { company: (id: string) => string; level: (level: string) => string },
): OnFilter[] {
  const on: OnFilter[] = [];
  const add = (key: string, label: string, without: Partial<JobFilters>) =>
    on.push({ key, label, without });
  const word: Record<ManyKey, (value: string) => string> = {
    country: (value) => value,
    city: (value) => value,
    kind: (value) => (value === UNSAID ? 'Other fields' : (FAMILY_LABEL[value] ?? value)),
    work: (value) => (value === UNSAID ? 'Terms not said' : TERM_LABEL[value as WorkTerm]),
    level: names.level,
    years: (value) =>
      value === UNSAID
        ? 'Years not said'
        : (YEARS_BANDS.find((band) => band.value === value)?.label ?? value).replace(
            'Up',
            'Asks up',
          ),
    company: names.company,
    stage: (value) => (value === UNSAID ? 'Stage not known' : value),
    size: (value) => (value === UNSAID ? 'Size not known' : `${value} people`),
    industry: (value) => (value === UNSAID ? 'Industry not known' : value),
    skill: (value) => value,
    currency: (value) => `Paid in ${currencyName(value)}`,
  };
  if (filters.q) add('q', `“${filters.q}”`, { q: '', isDeep: false });
  if (filters.isRemote) add('remote', 'Remote', { isRemote: false });
  for (const key of MANY) {
    for (const value of filters[key]) {
      add(`${key}:${value}`, word[key](value), {
        [key]: filters[key].filter((each) => each !== value),
        // Its figures go with it.
        ...(key === 'currency' ? { payFrom: null } : {}),
      });
    }
  }
  if (filters.isPayStated) add('pay', 'Pay stated', { isPayStated: false });
  if (filters.payFrom !== null)
    add('from', `${floorText(filters.currency[0] ?? HOME_CURRENCY, filters.payFrom)} or more`, {
      payFrom: null,
    });
  if (filters.posted !== null)
    add('posted', filters.posted === 1 ? 'Posted today' : `Last ${filters.posted} days`, {
      posted: null,
    });
  if (filters.isFollowed) add('followed', 'Companies you follow', { isFollowed: false });
  return on;
}
