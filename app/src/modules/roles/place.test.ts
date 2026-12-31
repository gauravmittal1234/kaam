import { describe, expect, it } from 'vitest';
import {
  broadPlace,
  isBroadPlace,
  knownPlace,
  nearestPlace,
  placesLike,
  tidyPlaces,
  unknownPlace,
} from './place';

const name = (text: string) => knownPlace(text)?.name ?? null;

describe('a place somebody asks for', () => {
  it.each([
    ['bangalore', 'Bengaluru'],
    ['Gurgaon', 'Delhi NCR'],
    ['Pune, Maharashtra', 'Pune'],
    ['london', 'London'],
    ['London, UK', 'London'],
    ['NYC', 'New York'],
    ['Washington, DC', 'Washington, DC'],
    ['münchen', 'Munich'],
    ['uae', 'United Arab Emirates'],
    ['the Netherlands', 'Netherlands'],
    ['Singapore', 'Singapore'],
    ['Surat Thani, Thailand', null],
    ['London, Ontario', null],
    ['Bangalor', null],
    ['India', null],
    ['California', null],
    ['', null],
  ])('reads "%s"', (typed, known) => expect(name(typed)).toBe(known));

  it('says which country a city abroad is in, as postings are read', () => {
    expect(knownPlace('dubai')?.abroad).toEqual({
      kind: 'city',
      country: 'United Arab Emirates',
      as: 'Dubai, United Arab Emirates',
    });
    expect(knownPlace('Singapore')?.abroad?.kind).toBe('country');
    expect(knownPlace('Pune')?.abroad).toBeNull();
  });

  it('keeps each once, and what it does not know as written', () => {
    expect(tidyPlaces(['Bangalore', 'Bengaluru', 'Salem', 'london'])).toEqual([
      'Bengaluru',
      'Salem',
      'London',
    ]);
  });

  it('offers what the first letters may mean', () => {
    expect(placesLike('lon')).toEqual([{ name: 'London', note: 'United Kingdom' }]);
    expect(placesLike('gurg')).toEqual([{ name: 'Delhi NCR', note: 'Gurgaon' }]);
    expect(placesLike('uk')[0]).toEqual({ name: 'United Kingdom', note: null });
    expect(placesLike('d').length).toBe(0);
    expect(placesLike('xq')).toEqual([]);
  });

  it('puts a slip right, and is kind about a place it does not know', () => {
    expect(nearestPlace('Bangalor')).toBe('Bengaluru');
    expect(nearestPlace('Lodnon')).toBeNull();
    expect(nearestPlace('Singapor')).toBe('Singapore');
    expect(unknownPlace('Bangalor')).toBe('We do not know “Bangalor”. Did you mean Bengaluru?');
    expect(unknownPlace('Salem')).toMatch(/^We do not know “Salem” yet\./);
    expect(unknownPlace('India')).toBe('Name a city in India, or choose remote.');
  });
});

it('says a place many people live in, and never the words somebody typed', () => {
  expect(broadPlace('HSR Layout, Bangalore')).toBe('Bengaluru');
  expect(broadPlace('Hosur')).toBe('Tamil Nadu');
  expect(broadPlace('Karnataka')).toBe('Karnataka');
  expect(broadPlace('Dubai')).toBe('Dubai');
  expect(broadPlace('Flat 5, 12 Elm Street, Smallham, United Kingdom')).toBe('United Kingdom');
  expect(broadPlace('12 Elm Street, Dubai')).toBe('Dubai');
  expect(broadPlace('12 Elm Street, London, Ontario, Canada')).toBe('Canada');
  expect(broadPlace('Nowhere Hill')).toBeNull();
  for (const name of ['Pune', 'Tamil Nadu', 'Dubai', 'Germany'])
    expect(isBroadPlace(name), name).toBe(true);
  for (const name of ['Asha', 'Hosur', 'dubai', 'Elm Street, United Kingdom', 'pune'])
    expect(isBroadPlace(name), name).toBe(false);
});
