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
import { ENGAGEMENT_LABEL, ENGAGEMENTS } from '@/lib/engagement';
import { shownName } from '@/lib/shown-name';
import {
  countryOf,
  FAMILY_LABEL,
  JOB_SORTS,
  MANY,
  PAY_FLOORS,
  POSTED_DAYS,
  SORT_LABEL,
  toQuery,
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
  payFrom: filters.payFrom === null ? [] : [String(filters.payFrom)],
  posted: filters.posted === null ? [] : [String(filters.posted)],
  followed: filters.isFollowed ? ['1'] : [],
  sort: [filters.sort],
});
const numberOf = (values: string[] | undefined) => (values?.[0] ? Number(values[0]) : null);
const fromPicked = (picked: Picked, filters: JobFilters): JobFilters => ({
  ...filters,
  ...Object.fromEntries(MANY.map((key) => [key, picked[key] ?? []])),
  isWorld: picked.where?.[0] === 'all',
  isRemote: Boolean(picked.remote?.length),
  isPayStated: Boolean(picked.isPayStated?.length),
  payFrom: numberOf(picked.payFrom),
  posted: numberOf(picked.posted),
  isFollowed: Boolean(picked.followed?.length),
  sort: (picked.sort?.[0] ?? 'best') as JobSort,
  page: 1,
});

/** What is on, as it was just pressed, and the way to change it. All of it is in the address. */
function useFiltering(filters: JobFilters, counts: Counts, total: number): Filtering {
  const router = useRouter();
  const [isPending, start] = useTransition();
  // What was applied shows at once; the list and the numbers follow.
  const [shown, show] = useOptimistic(filters);
  return {
    picked: toPicked(shown),
    counts,
    total,
    noun: ['job', 'jobs'],
    isPending,
    countFor: async (next) => {
      const found = await reach(() => countJobsAction(toQuery(fromPicked(next, shown))));
      return found.ok ? found : null;
    },
    onApply: (picked) => {
      const next = fromPicked(picked, shown);
      start(() => {
        show(next);
        router.push(`/jobs${toQuery(next)}`, { scroll: false });
      });
    },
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
        options: YEARS_BANDS.map(({ value, label }) => ({ value, label })),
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
        nameOf: (value) => FAMILY_LABEL[value] ?? value,
      },
      {
        key: 'work',
        legend: 'Terms',
        kind: 'many',
        options: ENGAGEMENTS.map((value) => ({ value, label: ENGAGEMENT_LABEL[value] })),
      },
    ],
  },
  {
    name: 'Pay',
    note: 'Most postings do not state pay. Those are left out here.',
    groups: [
      {
        key: 'isPayStated',
        legend: 'Stated or not',
        kind: 'many',
        options: [{ value: 'stated', label: 'Pay is stated' }],
      },
      {
        key: 'payFrom',
        legend: 'Reaches at least, a year',
        kind: 'one',
        any: 'Any pay',
        options: PAY_FLOORS.map((lakh) => ({
          value: String(lakh),
          label: `₹${lakh} lakh`,
          short: `₹${lakh} lakh or more`,
        })),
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
      { key: 'industry', legend: 'Industry', kind: 'many' },
      { key: 'stage', legend: 'Stage', kind: 'many', options: plain(stages) },
      {
        key: 'size',
        legend: 'People',
        kind: 'many',
        options: sizes.map((value) => ({ value, label: value, short: `${value} people` })),
      },
    ],
  },
  {
    name: 'Skills',
    isTucked: true,
    groups: [{ key: 'skill', legend: 'Asks for all of these', kind: 'many' }],
  },
];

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
  const filtering = useFiltering(filters, counts, total);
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
  return <SortPill sort={SORT} filtering={useFiltering(filters, counts, total)} />;
}
