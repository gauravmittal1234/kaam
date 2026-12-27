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
