import { describe, expect, it } from 'vitest';
import {
  countSet,
  isSet,
  offeredIn,
  pillText,
  withoutGroups,
  type FilterGroup,
  type Picked,
} from './filtering';

const where: FilterGroup = {
  key: 'where',
  legend: 'How far to look',
  kind: 'one',
  usual: ['near'],
  isFixed: true,
  options: [
    { value: 'near', label: 'India or remote' },
    { value: 'all', label: 'Everywhere' },
  ],
};
const country = (city: string) => (city.includes(', ') ? city.split(', ')[1] : 'India');
const city: FilterGroup = {
  key: 'city',
  legend: 'City',
  kind: 'many',
  nameOf: (value) => value.split(', ')[0] as string,
  sectionOf: country,
  rankOf: (value) => (country(value) === 'India' ? 0 : 1),
};
const posted: FilterGroup = {
  key: 'posted',
  legend: 'Date posted',
  kind: 'one',
  any: 'Any time',
  options: [{ value: '7', label: '7 days', short: 'Last 7 days' }],
};
const all = [where, city, posted];

describe('what a filter pill says', () => {
  it('has nothing to say while every group is as usual', () => {
    const picked: Picked = { where: ['near'], city: [] };
    expect(pillText(all, picked)).toBeNull();
    expect(countSet(all, picked)).toBe(0);
  });

  it('names the first choice and counts the rest', () => {
    const picked: Picked = { where: ['near'], city: ['Pune', 'London, United Kingdom'] };
    expect(pillText([where, city], picked)).toEqual({ first: 'Pune', more: 1 });
    expect(pillText([posted], { posted: ['7'] })).toEqual({ first: 'Last 7 days', more: 0 });
  });

  it('counts a changed usual choice, and takes the groups back to it', () => {
    const picked: Picked = { where: ['all'], city: ['Pune'], posted: ['7'] };
    expect(countSet(all, picked)).toBe(3);
    const back = withoutGroups([where, city], picked);
    expect(back).toEqual({ where: ['near'], city: [], posted: ['7'] });
    expect(isSet(where, back)).toBe(false);
  });
});

describe('the choices a panel offers', () => {
  it('puts India first, then the most found, and leaves none of the cities abroad out', () => {
    const counts = { 'London, United Kingdom': 90, Pune: 3, Bengaluru: 8, Mumbai: 0 };
    expect(offeredIn(city, counts, []).map(({ label, count }) => [label, count])).toEqual([
      ['Bengaluru', 8],
      ['Pune', 3],
      ['London', 90],
    ]);
  });

  it('keeps one that is on though it finds nothing now', () => {
    expect(offeredIn(city, { Pune: 3 }, ['Kochi']).map(({ value }) => value)).toEqual([
      'Pune',
      'Kochi',
    ]);
  });

  it('keeps the order of fixed choices, also those that find nothing', () => {
    expect(offeredIn(where, { all: 4 }, ['near']).map(({ value }) => value)).toEqual([
      'near',
      'all',
    ]);
  });
});
