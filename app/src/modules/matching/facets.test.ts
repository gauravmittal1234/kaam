import { expect, it } from 'vitest';
import { countFacets, setFilters, withoutFacet } from './facets';
import { DEFAULT_FILTERS, type FilterFacts } from './types';

const NOW = new Date('2026-12-27T06:00:00Z');
const role = (more: Partial<FilterFacts>): FilterFacts => ({
  cities: ['Bengaluru'],
  isRemote: false,
  engagement: 'full_time',
  fundingStage: null,
  companySize: null,
  industry: 'Fintech',
  postedAt: new Date('2026-12-24T06:00:00Z'),
  ...more,
});
const ROLES = [
  role({}),
  role({ cities: ['Bengaluru', 'Pune'], industry: null }),
  role({ cities: ['Pune'], isRemote: true, postedAt: null }),
];

it('counts each choice with the other filters kept', () => {
  const counts = countFacets(ROLES, { ...DEFAULT_FILTERS, city: 'Pune' }, NOW);
  expect(counts.city).toEqual({ Bengaluru: 2, Pune: 2 });
  expect(counts.industry).toEqual({ Fintech: 1 });
  expect(counts.remoteOnly).toEqual({ true: 1 });
  expect(counts.postedWithinDays).toEqual({ 7: 1, 14: 1, 30: 1 });
});

it('names what is on, and what taking each off would leave', () => {
  const filters = { ...DEFAULT_FILTERS, city: 'Mumbai', remoteOnly: true };
  expect(setFilters(ROLES, filters, NOW, {})).toEqual([
    { facet: 'city', label: 'Mumbai', without: 1 },
    { facet: 'remoteOnly', label: 'Remote', without: 0 },
  ]);
  expect({ ...filters, ...withoutFacet('city') }.city).toBeNull();
});
