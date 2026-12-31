import { describe, expect, it } from 'vitest';
import {
  daysAway,
  fromIndiaClock,
  indiaClock,
  indiaDate,
  isDay,
  writeDay,
  writeMoment,
  writeNearDay,
  writeShortDay,
} from './india-time';

describe('India time', () => {
  it('reads a typed clock time as India time, whatever the machine is set to', () => {
    expect(fromIndiaClock('2026-12-28T10:30')).toEqual(new Date('2026-12-28T05:00:00Z'));
    // Just after midnight in India it is still the day before in UTC.
    expect(fromIndiaClock('2027-01-01T00:15')).toEqual(new Date('2026-12-31T18:45:00Z'));
  });

  it.each(['2026-02-30T10:00', '2026-12-28T24:00', '2026-12-28 10:00', '2026-12-28T10:00Z', ''])(
    'refuses %j',
    (text) => expect(fromIndiaClock(text)).toBeNull(),
  );

  it('writes the moment back', () => {
    const at = new Date('2026-12-31T18:45:00Z');
    expect(indiaClock(at)).toBe('2027-01-01T00:15');
    expect(indiaDate(at)).toBe('2027-01-01');
    expect(writeMoment(at)).toBe('Fri 1 Jan 2027, 12:15 am');
    expect(writeMoment(new Date('2026-12-28T06:30:00Z'))).toBe('Mon 28 Dec 2026, 12:00 pm');
    expect(writeDay('2027-02-01')).toBe('Mon 1 Feb 2027');
  });

  it('counts the days to something by the calendar in India', () => {
    const now = new Date('2026-12-29T18:00:00Z'); // 11:30 at night on the 29th
    expect(daysAway(new Date('2026-12-29T18:20:00Z'), now)).toBe('today');
    expect(daysAway(new Date('2026-12-29T19:00:00Z'), now)).toBe('tomorrow');
    expect(daysAway(new Date('2027-01-08T05:00:00Z'), now)).toBe('in 10 days');
  });

  it('leaves the year out where no other could be meant', () => {
    const now = new Date('2026-12-31T06:00:00Z');
    expect(writeShortDay('2026-02-03', now)).toBe('3 Feb');
    expect(writeShortDay('2027-01-04', now)).toBe('4 Jan');
    expect(writeShortDay('2025-12-30', now)).toBe('30 Dec 2025');
    expect(writeNearDay('2027-01-04', now)).toBe('Mon 4 Jan');
    expect(writeNearDay('2027-09-01', now)).toBe('Wed 1 Sep 2027');
  });

  it('knows which days exist', () => {
    expect(isDay('2028-02-29')).toBe(true);
    expect(isDay('2027-02-29')).toBe(false);
  });
});
