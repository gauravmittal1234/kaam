import { DEFAULT_FILTERS, POSTED_WITHIN_DAYS, type FilterFacts, type MatchFilters } from './types';

/** How many jobs each choice in the filters would leave. Plain sums over what was read once. */

export const FACETS = [
  'city',
  'remoteOnly',
  'engagement',
  'industry',
  'fundingStage',
  'companySize',
  'postedWithinDays',
] as const;
export type Facet = (typeof FACETS)[number];

type Tests = {
  [Key in Facet]: (role: FilterFacts, value: MatchFilters[Key], now: Date) => boolean;
};
const TESTS: Tests = {
  city: (role, value) => value === null || role.cities.includes(value),
  remoteOnly: (role, value) => !value || role.isRemote,
  engagement: (role, value) => value === null || role.engagement === value,
  industry: (role, value) => value === null || role.industry === value,
  fundingStage: (role, value) => value === null || role.fundingStage === value,
  companySize: (role, value) => value === null || role.companySize === value,
  postedWithinDays: (role, value, now) =>
    value === null ||
    (role.postedAt !== null && now.getTime() - role.postedAt.getTime() <= value * 86_400_000),
};
const passes = (role: FilterFacts, filters: MatchFilters, now: Date, except?: Facet) =>
  FACETS.every(
    (facet) =>
      facet === except ||
      (TESTS[facet] as (role: FilterFacts, value: unknown, now: Date) => boolean)(
        role,
        filters[facet],
        now,
      ),
  );

/** For each facet, each choice and how many jobs it leaves with the other filters kept. */
export type FacetCounts = Record<Facet, Record<string, number>>;

export function countFacets(roles: FilterFacts[], filters: MatchFilters, now: Date): FacetCounts {
  const counts = Object.fromEntries(FACETS.map((facet) => [facet, {}])) as FacetCounts;
  for (const facet of FACETS) {
    const here = counts[facet];
    const add = (value: string) => {
      here[value] = (here[value] ?? 0) + 1;
    };
    for (const role of roles) {
      if (!passes(role, filters, now, facet)) continue;
      if (facet === 'city') role.cities.forEach(add);
      else if (facet === 'remoteOnly') {
        if (role.isRemote) add('true');
      } else if (facet === 'postedWithinDays') {
        for (const days of POSTED_WITHIN_DAYS) {
          if (TESTS.postedWithinDays(role, days, now)) add(String(days));
        }
      } else {
        const value = role[facet];
        if (value) add(value);
      }
    }
  }
  return counts;
}

export interface SetFilter {
  facet: Facet;
  label: string;
  /** How many jobs there would be without this one. */
  without: number;
}

const DAYS = (days: number) => `Last ${days} days`;

/** The filters that are on, in words. The search and the order are not among them. */
export function setFilters(
  roles: FilterFacts[],
  filters: MatchFilters,
  now: Date,
  engagementLabel: Record<string, string>,
): SetFilter[] {
  const label: Record<Facet, string | null> = {
    city: filters.city,
    remoteOnly: filters.remoteOnly ? 'Remote' : null,
    engagement: filters.engagement ? (engagementLabel[filters.engagement] ?? null) : null,
    industry: filters.industry,
    fundingStage: filters.fundingStage,
    companySize: filters.companySize ? `${filters.companySize} people` : null,
    postedWithinDays: filters.postedWithinDays ? DAYS(filters.postedWithinDays) : null,
  };
  return FACETS.flatMap((facet) =>
    label[facet] === null
      ? []
      : [
          {
            facet,
            label: label[facet],
            without: roles.filter((role) => passes(role, filters, now, facet)).length,
          },
        ],
  );
}

/** The filters with one of them taken off. */
export const withoutFacet = (facet: Facet): Partial<MatchFilters> => ({
  [facet]: DEFAULT_FILTERS[facet],
  page: 1,
});
