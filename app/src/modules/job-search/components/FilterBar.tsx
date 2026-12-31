'use client';

import { useRouter } from 'next/navigation';
import { useOptimistic, useTransition } from 'react';
import { countJobsAction } from '@/app/actions/jobs';
import { reach } from '@/components/forms';
import {
  FilterRow,
  SortPill,
  type FilterGroup,
  type Filtering,
  type FilterOption,
  type FilterPart,
  type Picked,
} from '@/components/ui';
import { TERM_LABEL, WORK_TERMS } from '@/lib/engagement';
import { shownName } from '@/lib/shown-name';
import {
  countryOf,
  currencyName,
  FAMILY_LABEL,
  floorsIn,
  floorText,
  PAY_CURRENCIES,
  HOME_CURRENCY,
  JOB_SORTS,
  MANY,
  POSTED_DAYS,
  SORT_LABEL,
  toQuery,
  UNSAID,
  YEARS_BANDS,
  type JobFilters,
  type JobSort,
} from '../filters';
import { otherNamesOf } from '@/modules/roles/place-names';
import type { Counts } from '../search';

/** Choices whose names or order the counts do not give. */
export interface Choices {
  companies: { value: string; label: string }[];
  levels: { value: string; label: string }[];
  stages: readonly string[];
  sizes: readonly string[];
}

/** The filters of the address as choices by group. The groups are named as they are counted. */
const toPicked = (filters: JobFilters): Picked => ({
  ...Object.fromEntries(MANY.map((key) => [key, filters[key]])),
  // A place asked for by name is looked for wherever it is: "everywhere" adds nothing to it.
  where:
    filters.isWorld && filters.city.length + filters.country.length === 0 && !filters.isRemote
      ? ['all']
      : [],
  remote: filters.isRemote ? ['1'] : [],
  isPayStated: filters.isPayStated ? ['stated'] : [],
  payFrom:
    filters.payFrom === null ? [] : [`${filters.currency[0] ?? HOME_CURRENCY}-${filters.payFrom}`],
  posted: filters.posted === null ? [] : [String(filters.posted)],
  followed: filters.isFollowed ? ['1'] : [],
  sort: [filters.sort],
});
const numberOf = (values: string[] | undefined) => (values?.[0] ? Number(values[0]) : null);
/** A figure stands with its currency, "USD-100", and goes with it. */
const floorOf = ({ payFrom, currency }: Picked): number | null => {
  const [of, floor] = payFrom?.[0]?.split('-') ?? [];
  return of === (currency?.[0] ?? HOME_CURRENCY) ? Number(floor) : null;
};
const fromPicked = <Filters extends JobFilters>(picked: Picked, filters: Filters): Filters => ({
  ...filters,
  ...Object.fromEntries(MANY.map((key) => [key, picked[key] ?? []])),
  isWorld: picked.where?.[0] === 'all',
  isRemote: Boolean(picked.remote?.length),
  isPayStated: Boolean(picked.isPayStated?.length),
  payFrom: floorOf(picked),
  posted: numberOf(picked.posted),
  isFollowed: Boolean(picked.followed?.length),
  sort: (picked.sort?.[0] ?? 'best') as JobSort,
  page: 1,
});

/** Where a filtered list stands, and who counts it. */
interface Place<Filters> {
  hrefOf: (filters: Filters) => string;
  count: (query: string) => ReturnType<typeof countJobsAction>;
}
const ALL_JOBS: Place<JobFilters> = {
  hrefOf: (filters) => `/jobs${toQuery(filters)}`,
  count: countJobsAction,
};

/** What is on, as it was just pressed, and the way to change it. All of it is in the address. */
export function useFiltering<Filters extends JobFilters>(
  filters: Filters,
  counts: Counts,
  total: number,
  { hrefOf, count }: Place<Filters>,
): Filtering & { go: (change: Partial<Filters>) => void; shown: Filters } {
  const router = useRouter();
  const [isPending, start] = useTransition();
  // What was applied shows at once; the list and the numbers follow.
  const [shown, show] = useOptimistic(filters);
  const open = (next: Filters) =>
    start(() => {
      show(next);
      router.push(hrefOf(next), { scroll: false });
    });
  return {
    shown,
    go: (change) => open({ ...shown, ...change, page: 1 }),
    picked: toPicked(shown),
    counts,
    total,
    noun: ['job', 'jobs'],
    isPending,
    countFor: async (next) => {
      const found = await reach(() => {
        const href = hrefOf(fromPicked(next, shown));
        return count(href.slice(href.indexOf('?') + 1 || href.length));
      });
      return found.ok ? found : null;
    },
    onApply: (picked) => open(fromPicked(picked, shown)),
  };
}

const SORT: FilterGroup = {
  key: 'sort',
  legend: 'Sort by',
  kind: 'one',
  usual: ['best'],
  isFixed: true,
  hasNoCounts: true,
  options: JOB_SORTS.map((value) => ({ value, label: SORT_LABEL[value] })),
};
const plain = (values: readonly string[]): FilterOption[] =>
  values.map((value) => ({ value, label: value }));

/** The last choice of a group: the jobs that say nothing of it, so that none is hidden unseen. */
const unsaid = (label: string, short: string): FilterOption => ({ value: UNSAID, label, short });
const unsaidLast = (value: string) => (value === UNSAID ? 1 : 0);

const indiaFirst = (country: string) => (country === 'India' ? 0 : 1);

const partsOf = ({ companies, levels, stages, sizes }: Choices): FilterPart[] => [
  {
    name: 'Place',
    find: 'Find a city or a country',
    note: 'With no place chosen: India and remote jobs.',
    isPlaces: true,
    groups: [
      {
        key: 'remote',
        place: 'home',
        legend: 'From home',
        kind: 'many',
        options: [{ value: '1', label: 'Remote' }],
      },
      {
        key: 'where',
        place: 'everywhere',
        legend: 'Everywhere',
        kind: 'many',
        options: [{ value: 'all', label: 'Anywhere in the world', short: 'Anywhere in the world' }],
      },
      {
        key: 'country',
        place: 'country',
        legend: 'Country',
        kind: 'many',
        usualPlace: 'India',
        rankOf: indiaFirst,
        wordsOf: otherNamesOf,
      },
      {
        key: 'city',
        place: 'city',
        legend: 'City',
        kind: 'many',
        nameOf: (city) => city.replace(/, [^,]+$/, ''),
        sectionOf: countryOf,
        rankOf: (city) => indiaFirst(countryOf(city)),
        wordsOf: otherNamesOf,
      },
    ],
  },
  {
    name: 'Experience',
    groups: [
      {
        key: 'years',
        legend: 'Years the posting asks for',
        kind: 'many',
        options: [
          ...YEARS_BANDS.map(({ value, label }) => ({ value, label })),
          unsaid('Does not say', 'Years not said'),
        ],
      },
      { key: 'level', legend: 'Level in the title', kind: 'many', options: levels },
    ],
  },
  {
    name: 'Date posted',
    groups: [
      {
        key: 'posted',
        legend: 'Date posted',
        kind: 'one',
        any: 'Any time',
        options: POSTED_DAYS.map((days) => ({
          value: String(days),
          label: days === 1 ? 'Last day' : `Last ${days} days`,
        })),
      },
    ],
  },
  {
    name: 'Kind of work',
    groups: [
      {
        key: 'kind',
        legend: 'Field',
        kind: 'many',
        nameOf: (value) => FAMILY_LABEL[value] ?? 'Other fields',
        rankOf: unsaidLast,
      },
      {
        key: 'work',
        legend: 'Terms',
        kind: 'many',
        options: [
          ...WORK_TERMS.map((value) => ({ value, label: TERM_LABEL[value] })),
          unsaid('Does not say', 'Terms not said'),
        ],
      },
    ],
  },
  {
    name: 'Pay',
    note: 'Most postings do not state pay. Those are left out here, and a figure for a year also leaves out pay by the hour or the day.',
    groups: [
      {
        key: 'isPayStated',
        legend: 'Stated or not',
        kind: 'many',
        options: [{ value: 'stated', label: 'Pay is stated' }],
      },
      {
        key: 'currency',
        legend: 'Paid in',
        kind: 'one',
        any: 'Any currency',
        nameOf: currencyName,
        rankOf: (code) => (code === HOME_CURRENCY ? 0 : 1),
        clears: ['payFrom'],
      },
      {
        key: 'payFrom',
        legend: 'Reaches at least, a year',
        kind: 'one',
        any: 'Any pay',
        // Only those of the chosen currency find anything, so only they are offered.
        options: PAY_CURRENCIES.flatMap((currency) =>
          floorsIn(currency).map((floor) => ({
            value: `${currency}-${floor}`,
            label: floorText(currency, floor),
            short: `${floorText(currency, floor)} or more`,
          })),
        ),
      },
    ],
  },
  {
    name: 'Company',
    groups: [
      {
        key: 'followed',
        legend: 'Followed',
        kind: 'many',
        options: [{ value: '1', label: 'Companies you follow' }],
      },
      {
        key: 'company',
        legend: 'Company',
        kind: 'many',
        nameOf: (value) =>
          shownName(companies.find((company) => company.value === value)?.label ?? 'A company'),
      },
      {
        key: 'industry',
        legend: 'Industry',
        kind: 'many',
        nameOf: (value) => (value === UNSAID ? 'Not known' : value),
        rankOf: unsaidLast,
      },
      {
        key: 'stage',
        legend: 'Stage',
        kind: 'many',
        options: [...plain(stages), unsaid('Not known', 'Stage not known')],
      },
      {
        key: 'size',
        legend: 'People',
        kind: 'many',
        options: [
          ...sizes.map((value) => ({ value, label: value, short: `${value} people` })),
          unsaid('Not known', 'Size not known'),
        ],
      },
    ],
  },
  {
    name: 'Skills',
    isTucked: true,
    groups: [{ key: 'skill', legend: 'Asks for all of these', kind: 'many' }],
  },
];

/** A person's own list has its four parts and a search in the same line, which leaves room for these. */
const OWN_PILLS = ['Place', 'Date posted', 'Company'];
/** The same over that list, which is as wide as they asked for in their preferences. */
export const ownPartsOf = (choices: Choices): FilterPart[] =>
  partsOf(choices).map((part) => ({
    ...part,
    isTucked: !OWN_PILLS.includes(part.name),
    groups: part.groups.filter((group) => group.key !== 'where'),
  }));

/** The filters over all jobs. Every choice says how many jobs it would show, the others as set. */
export function FilterBar({
  filters,
  counts,
  total,
  choices,
}: {
  filters: JobFilters;
  counts: Counts;
  total: number;
  choices: Choices;
}) {
  const filtering = useFiltering(filters, counts, total, ALL_JOBS);
  return <FilterRow label="Filters" parts={partsOf(choices)} sort={SORT} filtering={filtering} />;
}

/** How the list is ordered. */
export function SortMenu({
  filters,
  counts,
  total,
}: {
  filters: JobFilters;
  counts: Counts;
  total: number;
}) {
  return <SortPill sort={SORT} filtering={useFiltering(filters, counts, total, ALL_JOBS)} />;
}
