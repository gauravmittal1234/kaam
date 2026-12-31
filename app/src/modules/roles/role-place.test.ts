import { describe, expect, it } from 'vitest';
import { COUNTRY_NAMES } from './abroad';
import { INDIA_AREAS, INDIA_STATES, INDIA_TOWNS } from './india-places';
import { detectIndiaFit, INDIA_CITIES, INDIA_NAMES } from './location';
import { readRolePlace, rolePlaceProblem, rolePlacesLike } from './role-place';

describe('where a company says its role is', () => {
  it.each([
    ['bangalore', 'Bengaluru', 'IN'],
    ['Gurugram', 'Gurugram', 'IN'],
    ['Whitefield', 'Whitefield, Bengaluru', 'IN'],
    ['whitefield, bengaluru', 'Whitefield, Bengaluru', 'IN'],
    ['andheri east', 'Andheri East, Mumbai', 'IN'],
    ['Hosur', 'Hosur, Tamil Nadu', 'IN'],
    ['Salem', 'Salem, Tamil Nadu', 'IN'],
    ['karnataka', 'Karnataka', 'IN'],
    ['Pan India', 'India', 'IN'],
    ['Podunk, Tamil Nadu', 'Podunk, Tamil Nadu', 'IN'],
    ['Podunk, India', 'Podunk, India', 'IN'],
    ['dubai', 'Dubai, United Arab Emirates', 'AE'],
    ['UAE', 'United Arab Emirates', 'AE'],
    ['Singapore', 'Singapore', 'SG'],
    ['London, UK', 'London, UK', 'GB'],
    ['London, Ontario', 'London, Ontario', 'CA'],
    ['Sharjah, United Arab Emirates', 'Sharjah, United Arab Emirates', 'AE'],
  ])('reads "%s"', (typed, name, country) => {
    expect(readRolePlace(typed)).toEqual({ name, country });
    expect(rolePlaceProblem(typed, false)).toBeNull();
  });

  it.each(['Podunk', 'Remote', 'Anywhere', 'Bengaluru or Dubai', '', 'Hyderabad, Pakistan'])(
    'does not guess at "%s"',
    (typed) => {
      expect(readRolePlace(typed)).toBeNull();
      expect(rolePlaceProblem(typed, false)).toBeTruthy();
    },
  );

  it('is read the same way by matching', () => {
    const fit = (typed: string) => {
      const place = readRolePlace(typed)!;
      const { indiaFit, locations } = detectIndiaFit({
        locations: [place.name],
        countryCode: place.country,
        isRemote: false,
      });
      return [indiaFit, locations[0]!.indiaCity];
    };
    expect(fit('Whitefield')).toEqual(['india', 'Bengaluru']);
    expect(fit('Salem')).toEqual(['india', 'Salem']);
    expect(fit('Podunk, India')).toEqual(['india', null]);
    expect(fit('dubai')).toEqual(['elsewhere', null]);
  });

  it('says what to do about one it does not know', () => {
    expect(rolePlaceProblem('Bangalor', false)).toContain('Did you mean Bengaluru?');
    expect(rolePlaceProblem('Podunk', false)).toBe(
      'We do not know “Podunk”. Add its state or country, for example “Podunk, Tamil Nadu”.',
    );
    expect(rolePlaceProblem('Remote', false)).toMatch(/choose remote/);
    expect(rolePlaceProblem('Remote', true)).toMatch(/Name the country/);
    expect(rolePlaceProblem('Pune or Dubai', false)).toMatch(/more than one place/);
  });

  it('offers what the first letters may mean, in India first', () => {
    expect(rolePlacesLike('bangal')).toEqual(['Bengaluru']);
    expect(rolePlacesLike('white')[0]).toBe('Whitefield, Bengaluru');
    expect(rolePlacesLike('duba')[0]).toBe('Dubai, United Arab Emirates');
    expect(rolePlacesLike('hosu')).toEqual(['Hosur, Tamil Nadu']);
    expect(rolePlacesLike('kar')).toContain('Karnataka');
    expect(rolePlacesLike('uk')).toContain('United Kingdom');
    expect(rolePlacesLike('b')).toEqual([]);
    for (const typed of ['ind', 'mum', 'new', 'san', 'sa']) {
      for (const name of rolePlacesLike(typed)) expect(readRolePlace(name), name).not.toBeNull();
    }
  });

  it('knows every place it can offer', () => {
    const names = [
      ...INDIA_CITIES,
      ...INDIA_NAMES.map(([name]) => name),
      ...INDIA_TOWNS.map(({ name }) => name),
      ...INDIA_AREAS.map(({ name }) => name),
      ...INDIA_STATES,
    ];
    expect(names.filter((name) => readRolePlace(name)?.country !== 'IN')).toEqual([]);
    expect(COUNTRY_NAMES.filter((name) => readRolePlace(name)?.name !== name)).toEqual([]);
  });
});
