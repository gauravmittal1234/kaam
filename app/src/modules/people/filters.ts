import type { Engagement } from '@/lib/engagement';

/** What a search is narrowed by, and its address. Safe in client components. */
export interface PeopleFilters {
  /** Kind of work they are open to. */
  work: Engagement | null;
  minYears: number | null;
  city: string | null;
  isRemote: boolean;
  /** Only skills the role itself lists. */
  skills: string[];
  /** Of those who share it. */
  maxNotice: number | null;
}
export const NO_FILTERS: PeopleFilters = {
  work: null,
  minYears: null,
  city: null,
  isRemote: false,
  skills: [],
  maxNotice: null,
};
export const isFiltered = (filters: PeopleFilters) =>
  JSON.stringify(filters) !== JSON.stringify(NO_FILTERS);

/** Only choices we offer are in it, and never a word about a person. */
export function peopleHref(
  roleId: number,
  filters: PeopleFilters = NO_FILTERS,
  person?: string,
): string {
  const query = new URLSearchParams({ role: String(roleId) });
  if (filters.work) query.set('work', filters.work);
  if (filters.minYears !== null) query.set('years', String(filters.minYears));
  if (filters.city) query.set('city', filters.city);
  if (filters.isRemote) query.set('remote', '1');
  for (const skill of filters.skills) query.append('skill', skill);
  if (filters.maxNotice !== null) query.set('notice', String(filters.maxNotice));
  if (person) query.set('person', person);
  return `/hiring/people?${query}`;
}
