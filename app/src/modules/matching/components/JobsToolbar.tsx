'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useOptimistic, useTransition, type FormEvent, type ReactNode } from 'react';
import { countMatchesAction } from '@/app/actions/matches';
import { reach } from '@/components/forms';
import {
  ChipLink,
  DeckRow,
  Field,
  FilterRow,
  Icon,
  Segmented,
  Sideways,
  SortPill,
  Strip,
  type FilterGroup,
  type Filtering,
  type FilterPart,
  type Picked,
} from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { ENGAGEMENT_LABEL, ENGAGEMENTS } from '@/lib/engagement';
import { withoutFacet, type FacetCounts, type SetFilter } from '../facets';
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
const ONE_OF = ['city', 'engagement', 'industry', 'fundingStage', 'companySize'] as const;
const toPicked = (filters: MatchFilters): Picked => ({
  ...Object.fromEntries(ONE_OF.map((key) => [key, filters[key] === null ? [] : [filters[key]]])),
  remoteOnly: filters.remoteOnly ? ['true'] : [],
  postedWithinDays: filters.postedWithinDays === null ? [] : [String(filters.postedWithinDays)],
  sort: [filters.sort],
});
const fromPicked = (picked: Picked, filters: MatchFilters): MatchFilters => ({
  ...filters,
  ...Object.fromEntries(ONE_OF.map((key) => [key, picked[key]?.[0] ?? null])),
  remoteOnly: Boolean(picked.remoteOnly?.length),
  postedWithinDays: picked.postedWithinDays?.[0] ? Number(picked.postedWithinDays[0]) : null,
  sort: picked.sort?.[0] === 'newest' ? 'newest' : 'best',
  page: 1,
});
/** Those with a pill of their own: it says them, so no chip has to. */
const IN_PILLS: string[] = ['city', 'remoteOnly', 'postedWithinDays'];
const plain = (values: readonly string[]) => values.map((value) => ({ value, label: value }));

const partsOf = (choices: FilterChoices): FilterPart[] => [
  {
    name: 'Place',
    groups: [
      {
        key: 'remoteOnly',
        legend: 'From home',
        kind: 'many',
        options: [{ value: 'true', label: 'Remote only', short: 'Remote' }],
      },
      { key: 'city', legend: 'City', kind: 'one', any: 'Any city' },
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
    isTucked: true,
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
 * Which jobs: what the list is made from with the filters beside it, then the four lists, a search
 * (on a phone among the filters) and the order. The choices are kept in the address, so a filtered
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
  wishes,
}: {
  filters: MatchFilters;
  viewCounts: Record<MatchView, number>;
  /** How many jobs each choice would leave. */
  counts: FacetCounts;
  /** The filters that are on. */
  isOn: SetFilter[];
  total: number;
  choices: FilterChoices;
  /** What the list is made from: the first part of the bar. */
  wishes: ReactNode;
}) {
  const router = useRouter();
  const find = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    go({ search: String(new FormData(event.currentTarget).get('q') ?? '').trim() });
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
  const isNarrowed = isOn.length > 0 || filters.search !== '';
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
    <div className={styles.toolbar} data-busy={isPending || undefined}>
      <DeckRow className={styles.bar}>
        <div className={styles.wishes}>{wishes}</div>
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
      </DeckRow>
      <Strip className={styles.views}>
        <label className={styles.viewMenu}>
          <span className="visually-hidden">Which matches to show</span>
          <select
            value={shown.view}
            onChange={(event) => go({ view: event.target.value as MatchView })}
          >
            {MATCH_VIEWS.map((view) => (
              <option key={view} value={view}>
                {VIEW_ON_PHONE[view]}
                {isNarrowed
                  ? view === filters.view
                    ? ` (${total.toLocaleString('en-IN')})`
                    : ''
                  : ` (${viewCounts[view].toLocaleString('en-IN')})`}
              </option>
            ))}
          </select>
          <Icon name="down" size="sm" />
        </label>
        <Segmented
          label="Which matches to show"
          current={filters.view}
          options={MATCH_VIEWS.map((view) => ({
            value: view,
            label: VIEW_LABEL[view],
            // With a filter or a search on, only this list was counted with it.
            count: isNarrowed ? (view === filters.view ? total : undefined) : viewCounts[view],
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
                  isInPill
                  label="Newest first"
                  href={`/matches${filtersToQuery(filters, { sort: 'best', page: 1 })}`}
                />
              ) : null}
              {isOn.map((each) => (
                <On
                  key={each.facet}
                  isInPill={IN_PILLS.includes(each.facet)}
                  label={each.label}
                  href={`/matches${filtersToQuery(filters, withoutFacet(each.facet))}`}
                />
              ))}
              <li data-in-pill>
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
          <button type="submit" className="visually-hidden" tabIndex={-1}>
            Search
          </button>
        </form>
        <SortPill sort={SORT} filtering={filtering} />
      </Strip>
    </div>
  );
}

/** One that is on, with a way off. With room its own pill says it, when it has one. */
function On({ label, href, isInPill }: { label: string; href: string; isInPill?: boolean }) {
  return (
    <li data-in-pill={isInPill || undefined}>
      <ChipLink isOn label={label} href={href} />
    </li>
  );
}
