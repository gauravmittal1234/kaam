import { expect, it } from 'vitest';
import { countFacets, setFilters } from './facets';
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
  const counts = countFacets(ROLES, { ...DEFAULT_FILTERS, cities: ['Pune'] }, NOW);
  expect(counts.cities).toEqual({ Bengaluru: 2, Pune: 2 });
  expect(counts.industry).toEqual({ Fintech: 1 });
  expect(counts.isRemote).toEqual({ true: 1 });
  expect(counts.postedWithinDays).toEqual({ 7: 1, 14: 1, 30: 1 });
});

it('names what is on, and what taking each off would leave', () => {
  // Any place will do: the one with Mumbai or from home.
  const filters = { ...DEFAULT_FILTERS, cities: ['Mumbai', 'Bengaluru'], isRemote: true };
  expect(setFilters(ROLES, filters, NOW, {})).toEqual([
    { key: 'city:Mumbai', label: 'Mumbai', without: 3, off: { cities: ['Bengaluru'], page: 1 } },
    { key: 'city:Bengaluru', label: 'Bengaluru', without: 1, off: { cities: ['Mumbai'], page: 1 } },
    { key: 'remote', label: 'Remote', without: 2, off: { isRemote: false, page: 1 } },
  ]);
});
