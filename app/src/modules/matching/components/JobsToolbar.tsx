'use client';

import Link from 'next/link';
import type { FormEvent, ReactNode } from 'react';
import { countMatchesAction } from '@/app/actions/matches';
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
} from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import type { Counts } from '@/modules/job-search';
import { ownPartsOf, useFiltering, type Choices } from '@/modules/job-search/components/FilterBar';
import type { OnFilter } from '@/modules/job-search/filters';
import { NO_OWN_FILTERS, ownQuery, type OwnFilters } from '@/modules/job-search/own-filters';
import { MATCH_VIEWS, type MatchView } from '../types';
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

const SORT: FilterGroup = {
  key: 'sort',
  legend: 'Sort by',
  kind: 'one',
  usual: ['best'],
  isFixed: true,
  hasNoCounts: true,
  options: [
    { value: 'best', label: 'Best fit' },
    { value: 'newest', label: 'Newest' },
  ],
};
const MINE = {
  hrefOf: (filters: OwnFilters) => `/matches${ownQuery(filters)}`,
  count: countMatchesAction,
};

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
  on,
  total,
  choices,
  wishes,
}: {
  filters: OwnFilters;
  viewCounts: Record<MatchView, number>;
  /** How many jobs each choice would leave. */
  counts: Counts;
  /** The filters that are on. */
  on: OnFilter[];
  total: number;
  choices: Choices;
  /** What the list is made from: the first part of the bar. */
  wishes: ReactNode;
}) {
  const filtering = useFiltering(filters, counts, total, MINE);
  const { shown, go, isPending } = filtering;
  const find = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    go({ q: String(new FormData(event.currentTarget).get('q') ?? '').trim() });
  };
  const clear = `/matches${ownQuery({ ...NO_OWN_FILTERS, view: filters.view })}`;
  const isSorted = filters.sort !== 'best';
  const setCount = on.length + (isSorted ? 1 : 0);
  const isNarrowed = on.length > 0 || filters.q !== '';

  return (
    <div className={styles.toolbar} data-busy={isPending || undefined}>
      <DeckRow className={styles.bar}>
        <div className={styles.wishes}>{wishes}</div>
        <FilterRow label="Filters" parts={ownPartsOf(choices)} sort={SORT} filtering={filtering}>
          {/* A phone has one magnifier, in the top bar, for every job. This list is narrowed here. */}
          <form role="search" className={phone.phone} onSubmit={find}>
            <Field
              key={filters.q}
              label="Role or company"
              name="q"
              type="search"
              enterKeyHint="search"
              defaultValue={filters.q}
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
            href: `/matches${ownQuery(filters, { view, page: 1 })}`,
          }))}
        />
        <Sideways className={styles.ons}>
          {setCount > 0 || filters.q ? (
            <ul className={styles.on} aria-label="Filters that are on">
              {filters.q ? (
                <On
                  label={`“${filters.q}”`}
                  href={`/matches${ownQuery(filters, { q: '', page: 1 })}`}
                />
              ) : null}
              {isSorted ? (
                <On
                  isInPill
                  label="Newest first"
                  href={`/matches${ownQuery(filters, { sort: 'best', page: 1 })}`}
                />
              ) : null}
              {on.map((each) => (
                <On
                  key={each.key}
                  isInPill={/^(?:city|country|remote|posted)\b/.test(each.key)}
                  label={each.label}
                  href={`/matches${ownQuery(filters, { ...each.without, page: 1 })}`}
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
          {[...new URLSearchParams(ownQuery(filters, { q: '', page: 1 }))].map(([name, value]) => (
            <input key={`${name}=${value}`} type="hidden" name={name} value={value} />
          ))}
          <Icon name="search" size="sm" />
          <Field
            key={filters.q}
            label="Search roles and companies"
            hideLabel
            name="q"
            type="search"
            placeholder="Role or company"
            enterKeyHint="search"
            defaultValue={filters.q}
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
