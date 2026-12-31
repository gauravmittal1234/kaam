import { expect, it } from 'vitest';
import { findPlaces } from './find-places';

const places = ['Home', 'Interview prep', 'Interview notes', 'Preferences'].map((label) => ({
  href: `/${label}`,
  label,
  icon: 'home' as const,
}));
const found = (typed: string) => findPlaces(places, typed).map((place) => place.label);

it('finds pages by the start of any word', () => {
  expect(found('pre')).toEqual(['Interview prep', 'Preferences']);
  expect(found('INT no')).toEqual(['Interview notes']);
  expect(found('ome')).toEqual([]);
  expect(found('')).toHaveLength(4);
});

it('lists what is found by typing only once something is typed', () => {
  const offers = { href: '/o', label: 'Offers', icon: 'home' as const, isTyped: true };
  expect(findPlaces([...places, offers], '')).toHaveLength(4);
  expect(findPlaces([...places, offers], 'off')).toEqual([offers]);
});

it('finds a page by what is on it', () => {
  const company = { href: '/c', label: 'Company', icon: 'home' as const, words: 'logo website' };
  expect(findPlaces([...places, company], 'web')).toEqual([company]);
});
