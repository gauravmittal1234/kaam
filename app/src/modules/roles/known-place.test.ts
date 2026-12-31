import { expect, it } from 'vitest';
import { isKnownPlace, knownPlaceOf } from './known-place';

it('says a place many people live in, and never the words somebody typed', () => {
  expect(knownPlaceOf('HSR Layout, Bangalore')).toBe('Bengaluru');
  expect(knownPlaceOf('Hosur')).toBe('Tamil Nadu');
  expect(knownPlaceOf('Karnataka')).toBe('Karnataka');
  expect(knownPlaceOf('Dubai')).toBe('Dubai, United Arab Emirates');
  expect(knownPlaceOf('Flat 5, 12 Elm Street, Smallham, United Kingdom')).toBe('United Kingdom');
  expect(knownPlaceOf('Nowhere Hill')).toBeNull();
  for (const name of ['Pune', 'Tamil Nadu', 'Dubai, United Arab Emirates', 'Germany'])
    expect(isKnownPlace(name), name).toBe(true);
  for (const name of ['Asha', 'Hosur', 'dubai', 'Elm Street, United Kingdom', 'pune'])
    expect(isKnownPlace(name), name).toBe(false);
});
