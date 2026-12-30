'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useOptimistic, useState, useTransition, type FormEvent, type ReactNode } from 'react';
import {
  Button,
  ChipLink,
  DeckRow,
  Drawer,
  Field,
  Icon,
  Segmented,
  Sideways,
  Strip,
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

/**
 * Which jobs: the four lists, a search (on a phone among the filters), and one button for every
 * filter. The choices are kept
 * in the address, so a filtered list can be bookmarked; they describe roles and companies, and
 * nothing personal goes there. The search works before scripts have loaded.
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
  const [isOpen, setIsOpen] = useState(false);
  const find = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    go({ search: String(new FormData(event.currentTarget).get('q') ?? '').trim() });
  };
  const [isPending, start] = useTransition();
  // What was pressed shows at once; the list follows.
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
  const facet = (key: keyof FacetCounts) => counts[key];

  return (
    <div className={styles.toolbar} data-busy={isPending || undefined}>
      <DeckRow className={styles.bar}>
        <div className={styles.wishes}>{wishes}</div>
        <Button
          className={styles.filters}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          onClick={() => setIsOpen(true)}
        >
          <Icon name="sliders" size="sm" />
          <span className={styles.word}>Filters</span>
          {setCount > 0 ? (
            <span className={styles.setCount}>
              {setCount}
              <span className="visually-hidden"> set</span>
            </span>
          ) : null}
        </Button>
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
                  label="Newest first"
                  href={`/matches${filtersToQuery(filters, { sort: 'best', page: 1 })}`}
                />
              ) : null}
              {isOn.map((each) => (
                <On
                  key={each.facet}
                  label={each.label}
                  href={`/matches${filtersToQuery(filters, withoutFacet(each.facet))}`}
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
          <button type="submit" className="visually-hidden" tabIndex={-1}>
            Search
          </button>
        </form>
      </Strip>
      <Drawer
        title="Filters"
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        actions={
          <>
            <Button variant="primary" busy={isPending} onClick={() => setIsOpen(false)}>
              {total === 0
                ? 'No jobs fit'
                : `Show ${total.toLocaleString('en-IN')} ${total === 1 ? 'job' : 'jobs'}`}
            </Button>
            <Button
              variant="quiet"
              disabled={setCount === 0}
              onClick={() => go({ ...DEFAULT_FILTERS, view: filters.view, search: filters.search })}
            >
              Clear all
            </Button>
          </>
        }
      >
        <div className={styles.sheet}>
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
          <Chips legend="Sort by">
            {(['best', 'newest'] as const).map((sort) => (
              <Chip
                key={sort}
                name="sort"
                label={sort === 'best' ? 'Best fit first' : 'Newest first'}
                isOn={shown.sort === sort}
                onPick={() => go({ sort })}
              />
            ))}
          </Chips>
          <Pick
            legend="City"
            any="Any city"
            value={shown.city}
            options={choices.cities.map((city) => ({ value: city, label: city }))}
            counts={facet('city')}
            onPick={(city) => go({ city })}
          />
          <Chips legend="Remote">
            <Chip
              name="remote"
              type="checkbox"
              label="Remote only"
              count={facet('remoteOnly').true ?? 0}
              isOn={shown.remoteOnly}
              onPick={() => go({ remoteOnly: !shown.remoteOnly })}
            />
          </Chips>
          <Pick
            legend="Posted within"
            any="Any date"
            value={shown.postedWithinDays === null ? null : String(shown.postedWithinDays)}
            options={POSTED_WITHIN_DAYS.map((days) => ({
              value: String(days),
              label: `${days} days`,
            }))}
            counts={facet('postedWithinDays')}
            onPick={(days) => go({ postedWithinDays: days === null ? null : Number(days) })}
          />
          <Pick
            legend="Kind of work"
            any="Any kind"
            value={shown.engagement}
            options={ENGAGEMENTS.map((kind) => ({ value: kind, label: ENGAGEMENT_LABEL[kind] }))}
            counts={facet('engagement')}
            onPick={(engagement) => go({ engagement })}
          />
          <Pick
            legend="Industry"
            any="Any industry"
            value={shown.industry}
            options={choices.industries.map((value) => ({ value, label: value }))}
            counts={facet('industry')}
            onPick={(industry) => go({ industry })}
          />
          <Pick
            legend="Company stage"
            any="Any stage"
            value={shown.fundingStage}
            options={choices.fundingStages.map((value) => ({ value, label: value }))}
            counts={facet('fundingStage')}
            onPick={(fundingStage) => go({ fundingStage })}
          />
          <Pick
            legend="Company size"
            any="Any size"
            value={shown.companySize}
            options={choices.companySizes.map((value) => ({ value, label: `${value} people` }))}
            counts={facet('companySize')}
            onPick={(companySize) => go({ companySize })}
          />
          <p className={styles.note}>
            Roles are left out when their posting or company does not say this.
          </p>
        </div>
      </Drawer>
    </div>
  );
}

function On({ label, href }: { label: string; href: string }) {
  return (
    <li>
      <ChipLink isOn label={label} href={href} />
    </li>
  );
}

function Chips({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset className={styles.group}>
      <legend>{legend}</legend>
      <div>{children}</div>
    </fieldset>
  );
}

function Chip({
  name,
  type = 'radio',
  label,
  count,
  isOn,
  onPick,
}: {
  name: string;
  type?: 'radio' | 'checkbox';
  label: string;
  count?: number;
  isOn: boolean;
  onPick: () => void;
}) {
  return (
    <label className={styles.chip}>
      <input type={type} name={name} checked={isOn} onChange={onPick} />
      <span>{label}</span>
      {count === undefined ? null : <b>{count.toLocaleString('en-IN')}</b>}
    </label>
  );
}

/** One of several. A choice that would leave nothing is not offered, unless it is the one on. */
function Pick<Value extends string>({
  legend,
  any,
  value,
  options,
  counts,
  onPick,
}: {
  legend: string;
  any: string;
  value: Value | null;
  options: { value: Value; label: string }[];
  counts: Record<string, number>;
  onPick: (value: Value | null) => void;
}) {
  const offered = options.filter((option) => counts[option.value] || option.value === value);
  if (offered.length === 0) return null;
  return (
    <Chips legend={legend}>
      <Chip name={legend} label={any} isOn={value === null} onPick={() => onPick(null)} />
      {offered.map((option) => (
        <Chip
          key={option.value}
          name={legend}
          label={option.label}
          count={counts[option.value] ?? 0}
          isOn={option.value === value}
          onPick={() => onPick(option.value)}
        />
      ))}
    </Chips>
  );
}
