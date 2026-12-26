import Link from 'next/link';
import { Button, Field, SelectField } from '@/components/ui';
import { ENGAGEMENT_LABEL, ENGAGEMENTS } from '@/lib/engagement';
import { DEFAULT_FILTERS, POSTED_WITHIN_DAYS, type MatchFilters } from '../types';
import styles from './matches.module.css';

export interface FilterChoices {
  cities: readonly string[];
  fundingStages: readonly string[];
  companySizes: readonly string[];
  industries: readonly string[];
}

/**
 * Search, sort and filters as a plain form that reloads the page with the choices in
 * the address, so it works without scripts and a filtered list can be bookmarked.
 * The choices describe roles and companies; nothing personal goes into the address.
 */
export function MatchFiltersForm({
  filters,
  choices,
}: {
  filters: MatchFilters;
  choices: FilterChoices;
}) {
  const more = [
    filters.city,
    filters.remoteOnly,
    filters.engagement,
    filters.fundingStage,
    filters.companySize,
    filters.industry,
    filters.postedWithinDays,
  ].filter(Boolean).length;
  const isChanged = more > 0 || filters.search !== '' || filters.sort !== DEFAULT_FILTERS.sort;
  const clearHref =
    filters.view === DEFAULT_FILTERS.view ? '/matches' : `/matches?view=${filters.view}`;
  return (
    <form method="get" action="/matches" className={styles.filters} role="search">
      {filters.view !== DEFAULT_FILTERS.view ? (
        <input type="hidden" name="view" value={filters.view} />
      ) : null}
      <div className={styles.filterTop}>
        <Field
          label="Search roles and companies"
          hideLabel
          name="q"
          type="search"
          placeholder="Search by role or company"
          defaultValue={filters.search}
          maxLength={80}
          className={styles.search}
        />
        <SelectField label="Sort by" hideLabel name="sort" defaultValue={filters.sort}>
          <option value="best">Best fit first</option>
          <option value="newest">Newest first</option>
        </SelectField>
        <Button type="submit" variant="primary">
          Apply
        </Button>
        {isChanged ? (
          <Link href={clearHref} className={styles.clear}>
            Clear
          </Link>
        ) : null}
      </div>
      <details className={styles.more} open={more > 0}>
        <summary>
          Filters{more > 0 ? <span className={styles.moreCount}>{more} on</span> : null}
        </summary>
        <div className={styles.filterGrid}>
          <SelectField label="City" name="city" defaultValue={filters.city ?? ''}>
            <option value="">Any city</option>
            {choices.cities.map((city) => (
              <option key={city}>{city}</option>
            ))}
          </SelectField>
          <SelectField label="Kind of work" name="work" defaultValue={filters.engagement ?? ''}>
            <option value="">Any kind</option>
            {ENGAGEMENTS.map((kind) => (
              <option key={kind} value={kind}>
                {ENGAGEMENT_LABEL[kind]}
              </option>
            ))}
          </SelectField>
          <SelectField label="Company stage" name="stage" defaultValue={filters.fundingStage ?? ''}>
            <option value="">Any stage</option>
            {choices.fundingStages.map((stage) => (
              <option key={stage}>{stage}</option>
            ))}
          </SelectField>
          <SelectField label="Company size" name="size" defaultValue={filters.companySize ?? ''}>
            <option value="">Any size</option>
            {choices.companySizes.map((size) => (
              <option key={size} value={size}>
                {size} people
              </option>
            ))}
          </SelectField>
          <SelectField label="Industry" name="industry" defaultValue={filters.industry ?? ''}>
            <option value="">Any industry</option>
            {choices.industries.map((industry) => (
              <option key={industry}>{industry}</option>
            ))}
          </SelectField>
          <SelectField
            label="Posted within"
            name="posted"
            defaultValue={filters.postedWithinDays ? String(filters.postedWithinDays) : ''}
          >
            <option value="">Any time</option>
            {POSTED_WITHIN_DAYS.map((days) => (
              <option key={days} value={days}>
                Last {days} days
              </option>
            ))}
          </SelectField>
          <label className={styles.checkbox}>
            <input type="checkbox" name="remote" value="1" defaultChecked={filters.remoteOnly} />
            <span>Remote only</span>
          </label>
        </div>
        <p className={styles.filterNote}>
          Stage, size and industry are known for only some companies. Filtering by them leaves out
          roles at companies where the fact is not known. Filtering by kind of work leaves out
          postings that do not say.
        </p>
      </details>
    </form>
  );
}
