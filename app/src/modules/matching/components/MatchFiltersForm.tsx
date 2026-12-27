'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useRef, useState, useTransition, type ReactNode } from 'react';
import { Button, Field, Icon } from '@/components/ui';
import { ENGAGEMENT_LABEL, ENGAGEMENTS } from '@/lib/engagement';
import { filtersToQuery } from '../format';
import { DEFAULT_FILTERS, POSTED_WITHIN_DAYS, type MatchFilters } from '../types';
import styles from './matches.module.css';

export interface FilterChoices {
  cities: readonly string[];
  fundingStages: readonly string[];
  companySizes: readonly string[];
  industries: readonly string[];
}

/**
 * Search, sort and filters as a plain form that keeps the choices in the address, so a
 * filtered list can be bookmarked, and it still works before scripts have loaded. With
 * them, choosing a filter applies it at once.
 * On a phone everything but the search sits behind one "Filters" button.
 * The choices describe roles and companies; nothing personal goes into the address.
 */
export function MatchFiltersForm(props: { filters: MatchFilters; choices: FilterChoices }) {
  // Kept here, over the form that is made anew: picking one filter does not shut the rest away.
  const [isOpen, setIsOpen] = useState(false);
  return (
    <FiltersForm
      // A fresh form whenever the filters in the address change, so a cleared filter is not
      // still sitting in a drop-down.
      key={filtersToQuery(props.filters)}
      {...props}
      isOpen={isOpen}
      onToggle={() => setIsOpen(!isOpen)}
    />
  );
}

function FiltersForm({
  filters,
  choices,
  isOpen,
  onToggle,
}: {
  filters: MatchFilters;
  choices: FilterChoices;
  isOpen: boolean;
  onToggle: () => void;
}) {
  const panelId = useId();
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [isPending, start] = useTransition();
  const more = [
    filters.city,
    filters.remoteOnly,
    filters.engagement,
    filters.fundingStage,
    filters.companySize,
    filters.industry,
    filters.postedWithinDays,
  ].filter(Boolean).length;
  const isSorted = filters.sort !== DEFAULT_FILTERS.sort;
  const setCount = more + (isSorted ? 1 : 0);
  const isChanged = setCount > 0 || filters.search !== '';
  const clearHref =
    filters.view === DEFAULT_FILTERS.view ? '/matches' : `/matches?view=${filters.view}`;

  const apply = () => {
    if (!form.current) return;
    const query = new URLSearchParams();
    for (const [name, value] of new FormData(form.current)) {
      if (typeof value === 'string' && value && !(name === 'sort' && value === 'best')) {
        query.set(name, value);
      }
    }
    const text = query.toString();
    start(() => router.push(text ? `/matches?${text}` : '/matches', { scroll: false }));
  };

  return (
    <form
      ref={form}
      method="get"
      action="/matches"
      className={styles.filters}
      role="search"
      aria-busy={isPending}
      onSubmit={(event) => {
        event.preventDefault();
        apply();
      }}
    >
      {filters.view !== DEFAULT_FILTERS.view ? (
        <input type="hidden" name="view" value={filters.view} />
      ) : null}
      <div className={styles.filterTop}>
        <div className={styles.search}>
          <Icon name="search" size="sm" />
          <Field
            label="Search roles and companies"
            hideLabel
            name="q"
            type="search"
            placeholder="Role or company"
            enterKeyHint="search"
            defaultValue={filters.search}
            maxLength={80}
          />
        </div>
        <Button type="submit" className={styles.searchButton}>
          Search
        </Button>
        <Button
          className={styles.filtersButton}
          aria-expanded={isOpen}
          aria-controls={panelId}
          onClick={onToggle}
        >
          <Icon name="sliders" size="sm" />
          Filters
          {setCount > 0 ? (
            <span className={styles.setCount}>
              {setCount}
              <span className="visually-hidden"> set</span>
            </span>
          ) : null}
        </Button>
      </div>
      <div id={panelId} className={styles.pills} data-open={isOpen || undefined}>
        <Pill label="Sort by" name="sort" value={filters.sort} isOn={isSorted} onPick={apply}>
          <option value="best">Best fit first</option>
          <option value="newest">Newest first</option>
        </Pill>
        <Pill label="City" name="city" value={filters.city} onPick={apply}>
          <option value="">Any city</option>
          {choices.cities.map((city) => (
            <option key={city}>{city}</option>
          ))}
        </Pill>
        <label className={styles.pill} data-on={filters.remoteOnly || undefined}>
          <input
            type="checkbox"
            name="remote"
            value="1"
            defaultChecked={filters.remoteOnly}
            onChange={apply}
          />
          <span>Remote only</span>
        </label>
        <Pill
          label="Posted within"
          name="posted"
          value={filters.postedWithinDays ? String(filters.postedWithinDays) : null}
          onPick={apply}
        >
          <option value="">Any date</option>
          {POSTED_WITHIN_DAYS.map((days) => (
            <option key={days} value={days}>
              Last {days} days
            </option>
          ))}
        </Pill>
        <Pill label="Kind of work" name="work" value={filters.engagement} onPick={apply}>
          <option value="">Any kind of work</option>
          {ENGAGEMENTS.map((kind) => (
            <option key={kind} value={kind}>
              {ENGAGEMENT_LABEL[kind]}
            </option>
          ))}
        </Pill>
        <Pill label="Industry" name="industry" value={filters.industry} onPick={apply}>
          <option value="">Any industry</option>
          {choices.industries.map((industry) => (
            <option key={industry}>{industry}</option>
          ))}
        </Pill>
        <Pill label="Company stage" name="stage" value={filters.fundingStage} onPick={apply}>
          <option value="">Any company stage</option>
          {choices.fundingStages.map((stage) => (
            <option key={stage}>{stage}</option>
          ))}
        </Pill>
        <Pill label="Company size" name="size" value={filters.companySize} onPick={apply}>
          <option value="">Any company size</option>
          {choices.companySizes.map((size) => (
            <option key={size} value={size}>
              {size} people
            </option>
          ))}
        </Pill>
        {isChanged ? (
          <Link href={clearHref} className={styles.clear}>
            Clear
          </Link>
        ) : null}
      </div>
      {(filters.industry ?? filters.fundingStage ?? filters.companySize ?? filters.engagement) ? (
        <p className={styles.filterNote}>
          Roles are left out when their posting or company does not say this.
        </p>
      ) : null}
    </form>
  );
}

function Pill({
  label,
  name,
  value,
  isOn = Boolean(value),
  onPick,
  children,
}: {
  label: string;
  name: string;
  value: string | null;
  isOn?: boolean;
  onPick: () => void;
  children: ReactNode;
}) {
  return (
    <select
      className={styles.pill}
      name={name}
      aria-label={label}
      defaultValue={value ?? ''}
      data-on={isOn || undefined}
      onChange={onPick}
    >
      {children}
    </select>
  );
}
