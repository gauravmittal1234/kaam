'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useOptimistic, useState, useTransition, type FormEvent } from 'react';
import { countMatchesAction } from '@/app/actions/matches';
import { reach } from '@/components/forms';
import {
  Button,
  ChipLink,
  ChoiceChips,
  DeckRow,
  Field,
  FilterRow,
  Icon,
  Sideways,
  SortPill,
  type FilterGroup,
  type Filtering,
  type FilterPart,
  type Picked,
} from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { ENGAGEMENT_LABEL, ENGAGEMENTS } from '@/lib/engagement';
import { type FacetCounts, type SetFilter } from '../facets';
import { otherNamesOf } from '@/modules/roles/place-names';
import { filtersToQuery } from '../format';
import {
  DEFAULT_FILTERS,
  MATCH_VIEWS,
  POSTED_WITHIN_DAYS,
  type MatchFilters,
  type MatchView,
} from '../types';
import styles from './jobs.module.css';

const VIEW_LABEL: Record<MatchView, string> = {
  fits: 'Fits',
  outside: 'Outside',
  saved: 'Saved',
  dismissed: 'Not for me',
};

/** The same four, in a menu, where each stands alone and has to say what it is. */
const VIEW_ON_PHONE: Record<MatchView, string> = {
  fits: 'Fits you',
  outside: 'Outside your wishes',
  saved: 'Saved',
  dismissed: 'Not for me',
};

export interface FilterChoices {
  cities: readonly string[];
  fundingStages: readonly string[];
  companySizes: readonly string[];
  industries: readonly string[];
}

const SORT: FilterGroup = {
  key: 'sort',
  legend: 'Sort by',
  kind: 'one',
  usual: [DEFAULT_FILTERS.sort],
  isFixed: true,
  hasNoCounts: true,
  options: [
    { value: 'best', label: 'Best fit' },
    { value: 'newest', label: 'Newest' },
  ],
};
/** Everything the filters hold, by the name it is counted under. */
const ONE_OF = ['engagement', 'industry', 'fundingStage', 'companySize'] as const;
const toPicked = (filters: MatchFilters): Picked => ({
  ...Object.fromEntries(ONE_OF.map((key) => [key, filters[key] === null ? [] : [filters[key]]])),
  cities: filters.cities,
  isRemote: filters.isRemote ? ['true'] : [],
  postedWithinDays: filters.postedWithinDays === null ? [] : [String(filters.postedWithinDays)],
  sort: [filters.sort],
});
const fromPicked = (picked: Picked, filters: MatchFilters): MatchFilters => ({
  ...filters,
  ...Object.fromEntries(ONE_OF.map((key) => [key, picked[key]?.[0] ?? null])),
  cities: picked.cities ?? [],
  isRemote: Boolean(picked.isRemote?.length),
  postedWithinDays: picked.postedWithinDays?.[0] ? Number(picked.postedWithinDays[0]) : null,
  sort: picked.sort?.[0] === 'newest' ? 'newest' : 'best',
  page: 1,
});
const plain = (values: readonly string[]) => values.map((value) => ({ value, label: value }));

const partsOf = (choices: FilterChoices): FilterPart[] => [
  {
    // Where they want to work is up in the head. This only leaves out what the list has.
    name: 'Place',
    find: 'Find a city',
    note: 'Only narrows this list. What you look for stays as it is.',
    isPlaces: true,
    groups: [
      {
        key: 'isRemote',
        place: 'home',
        legend: 'From home',
        kind: 'many',
        options: [{ value: 'true', label: 'Remote' }],
      },
      { key: 'cities', place: 'city', legend: 'City', kind: 'many', wordsOf: otherNamesOf },
    ],
  },
  {
    name: 'Date posted',
    groups: [
      {
        key: 'postedWithinDays',
        legend: 'Date posted',
        kind: 'one',
        any: 'Any time',
        options: POSTED_WITHIN_DAYS.map((days) => ({
          value: String(days),
          label: `Last ${days} days`,
        })),
      },
    ],
  },
  {
    name: 'Kind of work',
    isTucked: true,
    groups: [
      {
        key: 'engagement',
        legend: 'Kind of work',
        kind: 'one',
        any: 'Any kind',
        options: ENGAGEMENTS.map((kind) => ({ value: kind, label: ENGAGEMENT_LABEL[kind] })),
      },
    ],
  },
  {
    name: 'Company',
    note: 'Roles are left out when their posting or company does not say this.',
    groups: [
      { key: 'industry', legend: 'Industry', kind: 'one', any: 'Any industry' },
      {
        key: 'fundingStage',
        legend: 'Stage',
        kind: 'one',
        any: 'Any stage',
        options: plain(choices.fundingStages),
      },
      {
        key: 'companySize',
        legend: 'People',
        kind: 'one',
        any: 'Any size',
        options: choices.companySizes.map((value) => ({
          value,
          label: value,
          short: `${value} people`,
        })),
      },
    ],
  },
];

/**
 * Which jobs, in one line: the four lists, a search (on a phone among the filters), the filters and
 * the order. The choices are kept in the address, so a filtered
 * list can be bookmarked; they describe roles and companies, and nothing personal goes there. The
 * search works before scripts have loaded.
 */
export function JobsToolbar({
  filters,
  viewCounts,
  counts,
  isOn,
  total,
  choices,
}: {
  filters: MatchFilters;
  /** How many each of the four has, with the filters that are on. */
  viewCounts: Record<MatchView, number>;
  /** How many jobs each choice would leave. */
  counts: FacetCounts;
  /** The filters that are on. */
  isOn: SetFilter[];
  total: number;
  choices: FilterChoices;
}) {
  const router = useRouter();
  /** A search that got no answer: the list stays, and it can be asked again. */
  const [missed, setMissed] = useState<string | null>(null);
  const search = (typed: string) => {
    setMissed(null);
    start(async () => {
      const next = { ...shown, search: typed, page: 1 };
      const found = await reach(() => countMatchesAction(filtersToQuery(next)));
      if (found.ok) start(() => go({ search: typed }));
      else setMissed(typed);
    });
  };
  const find = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    search(String(new FormData(event.currentTarget).get('q') ?? '').trim());
  };
  const [isPending, start] = useTransition();
  // What was applied shows at once; the list follows.
  const [shown, setShown] = useOptimistic(filters);
  const go = (change: Partial<MatchFilters>) => {
    const next = { ...shown, ...change, page: 1 };
    start(() => {
      setShown(next);
      router.push(`/matches${filtersToQuery(next)}`, { scroll: false });
    });
  };
  const clear = `/matches${filtersToQuery({ ...DEFAULT_FILTERS, view: filters.view })}`;
  const isSorted = filters.sort !== DEFAULT_FILTERS.sort;
  const setCount = isOn.length + (isSorted ? 1 : 0);
  const filtering: Filtering = {
    picked: toPicked(shown),
    counts,
    total,
    noun: ['job', 'jobs'],
    isPending,
    countFor: async (next) => {
      const found = await reach(() => countMatchesAction(filtersToQuery(fromPicked(next, shown))));
      return found.ok ? found : null;
    },
    onApply: (next) => go(fromPicked(next, shown)),
  };

  return (
    <DeckRow className={styles.bar} isBusy={isPending}>
      <label className={styles.viewMenu}>
        <span className="visually-hidden">Which matches to show</span>
        <select
          value={shown.view}
          onChange={(event) => go({ view: event.target.value as MatchView })}
        >
          {MATCH_VIEWS.map((view) => (
            <option key={view} value={view}>
              {VIEW_ON_PHONE[view]}
              {` (${viewCounts[view].toLocaleString('en-IN')})`}
            </option>
          ))}
        </select>
        <Icon name="down" size="sm" />
      </label>
      <ChoiceChips
        className={styles.views}
        label="Which matches to show"
        current={filters.view}
        options={MATCH_VIEWS.map((view) => ({
          value: view,
          label: VIEW_LABEL[view],
          count: viewCounts[view],
          href: `/matches${filtersToQuery(filters, { view, page: 1 })}`,
        }))}
      />
      <Sideways className={styles.ons}>
        {setCount > 0 || filters.search ? (
          <ul className={styles.on} aria-label="Filters that are on">
            {filters.search ? (
              <On
                label={`“${filters.search}”`}
                href={`/matches${filtersToQuery(filters, { search: '', page: 1 })}`}
              />
            ) : null}
            {isSorted ? (
              <On
                label="Newest first"
                href={`/matches${filtersToQuery(filters, { sort: 'best', page: 1 })}`}
              />
            ) : null}
            {isOn.map((each) => (
              <On
                key={each.key}
                label={each.label}
                href={`/matches${filtersToQuery(filters, each.off)}`}
              />
            ))}
            <li>
              <Link href={clear} scroll={false} className={styles.clear}>
                Clear
              </Link>
            </li>
          </ul>
        ) : null}
      </Sideways>
      <form
        method="get"
        action="/matches"
        role="search"
        className={styles.search}
        aria-busy={isPending}
        onSubmit={find}
      >
        {[...new URLSearchParams(filtersToQuery(filters, { search: '', page: 1 }))].map(
          ([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ),
        )}
        <Icon name="search" size="sm" />
        <Field
          key={filters.search}
          label="Search roles and companies"
          hideLabel
          name="q"
          type="search"
          placeholder="Role or company"
          enterKeyHint="search"
          defaultValue={filters.search}
          maxLength={80}
        />
        {filters.search ? (
          <Link
            href={`/matches${filtersToQuery(filters, { search: '', page: 1 })}`}
            scroll={false}
            className={styles.wipe}
            aria-label="Clear the search"
          >
            <Icon name="x" size="sm" />
          </Link>
        ) : null}
        <button type="submit" className="visually-hidden" tabIndex={-1}>
          Search
        </button>
      </form>
      {missed === null ? null : (
        <p role="alert" className={styles.missedSearch}>
          Could not load.
          <Button size="sm" onClick={() => search(missed)}>
            Try again
          </Button>
        </p>
      )}
      <FilterRow label="Filters" parts={partsOf(choices)} sort={SORT} filtering={filtering}>
        {/* A phone has one magnifier, in the top bar, for every job. This list is narrowed here. */}
        <form role="search" className={phone.phone} onSubmit={find}>
          <Field
            key={filters.search}
            label="Role or company"
            name="q"
            type="search"
            enterKeyHint="search"
            defaultValue={filters.search}
            maxLength={80}
          />
        </form>
      </FilterRow>
      <SortPill sort={SORT} filtering={filtering} />
    </DeckRow>
  );
}

/** One that is on, with a way off. */
function On({ label, href }: { label: string; href: string }) {
  return (
    <li>
      <ChipLink isOn label={label} href={href} />
    </li>
  );
}
