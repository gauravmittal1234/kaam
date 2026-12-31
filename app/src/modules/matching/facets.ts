import { DEFAULT_FILTERS, POSTED_WITHIN_DAYS, type FilterFacts, type MatchFilters } from './types';

/** How many jobs each choice in the filters would leave. Plain sums over what was read once. */

const FACETS = [
  'place',
  'engagement',
  'industry',
  'fundingStage',
  'companySize',
  'postedWithinDays',
] as const;
type Facet = (typeof FACETS)[number];
/** The choices of a place are counted apart: any one of them will do. */
const COUNTED = [
  'cities',
  'isRemote',
  'engagement',
  'industry',
  'fundingStage',
  'companySize',
  'postedWithinDays',
] as const;

const isWithin = (role: FilterFacts, days: number, now: Date) =>
  role.postedAt !== null && now.getTime() - role.postedAt.getTime() <= days * 86_400_000;
const isOne = (value: string | null, wanted: string | null) => wanted === null || value === wanted;
const TESTS: Record<Facet, (role: FilterFacts, filters: MatchFilters, now: Date) => boolean> = {
  place: (role, { cities, isRemote }) =>
    (cities.length === 0 && !isRemote) ||
    (isRemote && role.isRemote) ||
    role.cities.some((city) => cities.includes(city)),
  engagement: (role, filters) => isOne(role.engagement, filters.engagement),
  industry: (role, filters) => isOne(role.industry, filters.industry),
  fundingStage: (role, filters) => isOne(role.fundingStage, filters.fundingStage),
  companySize: (role, filters) => isOne(role.companySize, filters.companySize),
  postedWithinDays: (role, { postedWithinDays: days }, now) =>
    days === null || isWithin(role, days, now),
};
const passes = (role: FilterFacts, filters: MatchFilters, now: Date, except?: Facet) =>
  FACETS.every((facet) => facet === except || TESTS[facet](role, filters, now));

/** For each group, each choice and how many jobs it leaves with the other filters kept. */
export type FacetCounts = Record<(typeof COUNTED)[number], Record<string, number>>;

export function countFacets(roles: FilterFacts[], filters: MatchFilters, now: Date): FacetCounts {
  const counts = Object.fromEntries(COUNTED.map((key) => [key, {}])) as FacetCounts;
  const add = (key: keyof FacetCounts, value: string) => {
    counts[key][value] = (counts[key][value] ?? 0) + 1;
  };
  for (const role of roles) {
    for (const facet of FACETS) {
      if (!passes(role, filters, now, facet)) continue;
      if (facet === 'place') {
        for (const city of role.cities) add('cities', city);
        if (role.isRemote) add('isRemote', 'true');
      } else if (facet === 'postedWithinDays') {
        for (const days of POSTED_WITHIN_DAYS) {
          if (isWithin(role, days, now)) add(facet, String(days));
        }
      } else {
        const value = role[facet];
        if (value) add(facet, value);
      }
    }
  }
  return counts;
}

export interface SetFilter {
  key: string;
  label: string;
  /** How many jobs there would be without this one. */
  without: number;
  /** What takes it off. */
  off: Partial<MatchFilters>;
}

const DAYS = (days: number) => `Last ${days} days`;

/** The filters that are on, in words. The search and the order are not among them. */
export function setFilters(
  roles: FilterFacts[],
  filters: MatchFilters,
  now: Date,
  engagementLabel: Record<string, string>,
): SetFilter[] {
  const on: { key: string; label: string; off: Partial<MatchFilters> }[] = [
    ...filters.cities.map((city) => ({
      key: `city:${city}`,
      label: city,
      off: { cities: filters.cities.filter((each) => each !== city) },
    })),
    ...(filters.isRemote ? [{ key: 'remote', label: 'Remote', off: { isRemote: false } }] : []),
  ];
  const add = (key: Exclude<Facet, 'place'>, label: string | null | undefined) => {
    if (label) on.push({ key, label, off: { [key]: DEFAULT_FILTERS[key] } });
  };
  add('engagement', filters.engagement && engagementLabel[filters.engagement]);
  add('industry', filters.industry);
  add('fundingStage', filters.fundingStage);
  add('companySize', filters.companySize && `${filters.companySize} people`);
  add('postedWithinDays', filters.postedWithinDays ? DAYS(filters.postedWithinDays) : null);
  return on.map((each) => ({
    ...each,
    without: roles.filter((role) => passes(role, { ...filters, ...each.off }, now)).length,
    off: { ...each.off, page: 1 },
  }));
}
