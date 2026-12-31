import { describe, expect, it } from 'vitest';
import { detectIndiaFit, indiaCityOf, placeLocation } from './location';

describe('indiaCityOf', () => {
  it.each([
    ['Bangalore, India', 'Bengaluru'],
    ['Bengaluru-VTP, India', 'Bengaluru'],
    ['Gurgaon', 'Delhi NCR'],
    ['Gurugram, Haryana', 'Delhi NCR'],
    ['Noida', 'Delhi NCR'],
    ['New Delhi', 'Delhi NCR'],
    ['Delhi NCR', 'Delhi NCR'],
    ['Navi Mumbai', 'Mumbai'],
    ['Hyderabad, Telangana, India', 'Hyderabad'],
    ['Pune', 'Pune'],
    ['Cochin', 'Kochi'],
    ['Remote, India', null],
    ['Indianapolis, Indiana', null],
    ['San Francisco', null],
    ['Whitefield', 'Bengaluru'],
    ['Andheri East', 'Mumbai'],
    ['Bhiwandi', 'Mumbai'],
    ['Manesar', 'Delhi NCR'],
    ['Sriperumbudur', 'Chennai'],
    ['Hosur', 'Hosur'],
    ['Rourkela, Odisha', 'Rourkela'],
    ['Belgaum', 'Belagavi'],
    ['Salem, Tamil Nadu', 'Salem'],
    ['Salem', null],
    ['Salem, Oregon', null],
    ['Whitefield, New Hampshire', null],
    ['Karnataka', null],
  ])('%s → %s', (text, city) => {
    expect(indiaCityOf(text)).toBe(city);
  });
});

describe('placeLocation', () => {
  it('knows India by city, by the word, or by the country code the feed gave', () => {
    expect(placeLocation('Pune')).toEqual({ name: 'Pune', indiaCity: 'Pune', isIndia: true });
    expect(placeLocation('Remote, India')).toMatchObject({ indiaCity: null, isIndia: true });
    expect(placeLocation('multiple', 'IN')).toMatchObject({ indiaCity: null, isIndia: true });
    expect(placeLocation('Indiana, USA')).toMatchObject({ isIndia: false });
    expect(placeLocation('London', 'GB')).toMatchObject({ isIndia: false });
  });

  it('knows India by the state', () => {
    expect(placeLocation('Karnataka')).toMatchObject({ indiaCity: null, isIndia: true });
    expect(placeLocation('Punjab')).toMatchObject({ isIndia: true });
    expect(placeLocation('Lahore, Punjab, Pakistan')).toMatchObject({ isIndia: false });
  });
});

describe('detectIndiaFit', () => {
  const fit = (
    locations: string[],
    isRemote: boolean | null = false,
    countryCode: string | null = null,
  ) => detectIndiaFit({ locations, isRemote, countryCode }).indiaFit;

  it('an office in India is India, even among offices elsewhere', () => {
    expect(fit(['Bengaluru, India'])).toBe('india');
    expect(fit(['San Francisco', 'Hyderabad'])).toBe('india');
    expect(fit(['Mumbai'], null)).toBe('india');
  });

  it('remote and open to India is remote India', () => {
    expect(fit(['Remote, India'], true)).toBe('remote_india');
    expect(fit(['Bangalore, India', 'Remote, India', 'Remote, Poland'], true)).toBe('remote_india');
    expect(fit(['Remote'], true, 'IN')).toBe('remote_india');
  });

  it('remote with no country named is unclear, not assumed to include India', () => {
    expect(fit(['Remote'], true)).toBe('remote_unclear');
    expect(fit([], true)).toBe('remote_unclear');
    expect(fit(['Remote - APAC'], true)).toBe('remote_unclear');
    expect(fit(['Anywhere'], true)).toBe('remote_unclear');
  });

  it('everything else is elsewhere', () => {
    expect(fit(['Remote, United States'], true)).toBe('elsewhere');
    expect(fit(['Remote - EMEA'], true)).toBe('elsewhere');
    expect(fit(['London'])).toBe('elsewhere');
    expect(fit([])).toBe('elsewhere');
    expect(fit(['Remote'], null)).toBe('remote_unclear');
    expect(fit(['São Paulo'], true, 'BR')).toBe('elsewhere');
  });

  it('returns each place with the city it recognised', () => {
    expect(
      detectIndiaFit({ locations: ['Gurgaon', 'Berlin'], isRemote: false, countryCode: null })
        .locations,
    ).toEqual([
      { name: 'Gurgaon', indiaCity: 'Delhi NCR', isIndia: true },
      { name: 'Berlin', indiaCity: null, isIndia: false },
    ]);
  });
});
