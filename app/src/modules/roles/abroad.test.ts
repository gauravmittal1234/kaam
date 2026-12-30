import { describe, expect, it } from 'vitest';
import { abroadOf } from './abroad';

const read = (name: string) => {
  const { countries, cities } = abroadOf(name);
  return [countries.join(' + '), cities.join(' + ')];
};

describe('a place outside India', () => {
  it.each([
    ['San Francisco, United States', 'United States', 'San Francisco, United States'],
    ['US-WA-Bellevue', 'United States', 'Bellevue, United States'],
    ['SG - Singapore', 'Singapore', ''],
    ['New York City', 'United States', 'New York, United States'],
    ['Washington, D.C.', 'United States', 'Washington, DC, United States'],
    ['GB-London, United Kingdom', 'United Kingdom', 'London, United Kingdom'],
    ['Tokyo, JPN', 'Japan', 'Tokyo, Japan'],
    ['Zürich, Switzerland', 'Switzerland', 'Zurich, Switzerland'],
    ['Tokyo Japan', 'Japan', 'Tokyo, Japan'],
  ])('reads "%s"', (name, country, city) => expect(read(name)).toEqual([country, city]));

  it('tells a state from a country of the same letters', () => {
    expect(read('Munich, DE')).toEqual(['Germany', 'Munich, Germany']);
    expect(read('Toronto, CA')).toEqual(['Canada', 'Toronto, Canada']);
    expect(read('Palo Alto, CA')).toEqual(['United States', 'Palo Alto, United States']);
    expect(read('US-CA-Dublin')).toEqual(['United States', 'Dublin, United States']);
    expect(read('Dublin')).toEqual(['Ireland', 'Dublin, Ireland']);
  });

  it('names no city for remote work, and every country named', () => {
    expect(read('Remote - UK')).toEqual(['United Kingdom', '']);
    expect(read('Remote, Germany, Berlin')).toEqual(['Germany', '']);
    expect(read('US / Canada')).toEqual(['United States + Canada', '']);
    expect(read('London OR Dublin')).toEqual([
      'United Kingdom + Ireland',
      'London, United Kingdom + Dublin, Ireland',
    ]);
  });

  it.each(['N/A', 'Remote', 'EMEA', 'Georgia', 'North America', 'LOCATION', ''])(
    'says nothing of "%s"',
    (name) => expect(read(name)).toEqual(['', '']),
  );
});
