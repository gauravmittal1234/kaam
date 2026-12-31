import { expect, it } from 'vitest';
import { toIndiaClock, ZONE_NAMES, zoneAfter } from './time-zones';

it('turns the clock of a place into India time, in winter and in summer', () => {
  expect(toIndiaClock('2027-01-05T10:00', 'India')).toBe('2027-01-05T10:00');
  expect(toIndiaClock('2027-01-05T10:00', 'London (UK)')).toBe('2027-01-05T15:30');
  expect(toIndiaClock('2027-07-05T10:00', 'London (UK)')).toBe('2027-07-05T14:30');
  expect(toIndiaClock('2027-01-05T17:00', 'San Francisco (US Pacific)')).toBe('2027-01-06T06:30');
  // The morning summer time starts in New York.
  expect(toIndiaClock('2027-03-14T09:00', 'New York (US Eastern)')).toBe('2027-03-14T18:30');
});
it('knows every zone it offers, and no other', () => {
  for (const zone of ZONE_NAMES) expect(toIndiaClock('2027-01-05T10:00', zone)).not.toBeNull();
  expect(toIndiaClock('2027-01-05T10:00', 'Atlantis')).toBeNull();
  expect(toIndiaClock('soon', 'India')).toBeNull();
});
it('reads the letters after a time, and says when it cannot tell', () => {
  expect(['IST', ' (EST)', ' PT, Zoom', ' GMT', ' UTC+5:30'].map(zoneAfter)).toEqual([
    'India',
    'New York (US Eastern)',
    'San Francisco (US Pacific)',
    'UTC',
    'India',
  ]);
  expect([' CST', ' GMT+8'].map(zoneAfter)).toEqual([null, null]);
  expect([' on Teams', ' to meet Asha', ''].map(zoneAfter)).toEqual([
    undefined,
    undefined,
    undefined,
  ]);
});
