import { describe, expect, it } from 'vitest';
import {
  addDays,
  formatWhen,
  indiaDateOf,
  indiaInstant,
  isRealDate,
  openRanges,
  slotStarts,
  weekdayOf,
  type AvailabilityChange,
  type WeeklyHours,
} from './schedule';

const week = (weekday: number, from: number, to: number): WeeklyHours => ({
  weekday,
  startMinute: from * 60,
  endMinute: to * 60,
});
const change = (
  onDate: string,
  isAvailable: boolean,
  from: number,
  to: number,
): AvailabilityChange => ({ onDate, isAvailable, startMinute: from * 60, endMinute: to * 60 });
const whens = (dates: Date[]) => dates.map((date) => date.toISOString());

describe('dates in India', () => {
  it('turns the day at midnight in India, not at midnight UTC', () => {
    expect(indiaDateOf(new Date('2026-12-31T18:29:59Z'))).toBe('2026-12-31');
    expect(indiaDateOf(new Date('2026-12-31T18:30:00Z'))).toBe('2027-01-01');
    expect(indiaInstant('2027-01-01', 0).toISOString()).toBe('2026-12-31T18:30:00.000Z');
    // The end of a day is the start of the next.
    expect(indiaInstant('2027-01-31', 1440)).toEqual(indiaInstant('2027-02-01', 0));
  });

  it('counts days over month ends, leap days and year ends', () => {
    expect(addDays('2027-01-31', 1)).toBe('2027-02-01');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(weekdayOf('2026-12-28')).toBe(1);
    expect(weekdayOf('2027-01-03')).toBe(7);
  });

  it('knows a real date from one that only looks like it', () => {
    expect(isRealDate('2028-02-29')).toBe(true);
    for (const bad of ['2027-02-29', '2027-04-31', '2027-13-01', '27-01-01', '']) {
      expect(isRealDate(bad), bad).toBe(false);
    }
  });

  it('says a time in words, the same on every machine', () => {
    expect(formatWhen(new Date('2027-01-02T13:30:00Z'))).toBe('Sat 2 Jan, 7:00 pm');
    expect(formatWhen(new Date('2026-12-31T18:30:00Z'))).toBe('Fri 1 Jan, 12:00 am');
    expect(formatWhen(new Date('2027-01-02T06:45:00Z'))).toBe('Sat 2 Jan, 12:15 pm');
  });
});

describe('open hours on one date', () => {
  it('joins hours that touch or overlap', () => {
    // 28 Dec 2026 is a Monday.
    expect(
      openRanges('2026-12-28', [week(1, 18, 20), week(1, 19, 21), week(1, 21, 22)], []),
    ).toEqual([{ start: 1080, end: 1320 }]);
  });

  it('adds extra hours and takes hours away, on that date only', () => {
    const weekly = [week(1, 18, 21)];
    const changes = [change('2026-12-28', false, 19, 20), change('2026-12-29', true, 10, 11)];
    expect(openRanges('2026-12-28', weekly, changes)).toEqual([
      { start: 1080, end: 1140 },
      { start: 1200, end: 1260 },
    ]);
    expect(openRanges('2026-12-29', weekly, changes)).toEqual([{ start: 600, end: 660 }]);
    expect(openRanges('2027-01-04', weekly, changes)).toEqual([{ start: 1080, end: 1260 }]);
  });

  it('lets time taken away win over extra time on the same date', () => {
    expect(
      openRanges(
        '2026-12-29',
        [],
        [change('2026-12-29', true, 10, 12), change('2026-12-29', false, 0, 24)],
      ),
    ).toEqual([]);
  });
});

describe('slots', () => {
  const now = new Date('2026-12-27T06:30:00Z'); // Sunday noon in India

  it('start every half hour and end inside the open hours', () => {
    const input = { weekly: [week(2, 18, 19)], changes: [], now, busy: [], days: 7 };
    expect(whens(slotStarts({ ...input, minutes: 20 }))).toEqual([
      '2026-12-29T12:30:00.000Z',
      '2026-12-29T13:00:00.000Z',
    ]);
    // 6:30 + 45 minutes would run past 7:00.
    expect(whens(slotStarts({ ...input, minutes: 45 }))).toEqual(['2026-12-29T12:30:00.000Z']);
  });

  it('leave out anything less than a day away, and allow exactly a day', () => {
    const weekly = [week(1, 11, 13)];
    expect(whens(slotStarts({ weekly, changes: [], now, busy: [], days: 3, minutes: 20 }))).toEqual(
      ['2026-12-28T06:30:00.000Z', '2026-12-28T07:00:00.000Z'],
    );
  });

  it('leave out what overlaps a booking, and keep what only touches it', () => {
    const busy = [
      { startsAt: new Date('2026-12-29T13:00:00Z'), endsAt: new Date('2026-12-29T13:45:00Z') },
    ];
    const input = { weekly: [week(2, 18, 20)], changes: [], now, busy, days: 7 };
    // 6:00, 7:30 stay; 6:30 is taken and 7:00 begins before 7:15.
    expect(whens(slotStarts({ ...input, minutes: 20 }))).toEqual([
      '2026-12-29T12:30:00.000Z',
      '2026-12-29T14:00:00.000Z',
    ]);
    // A 45-minute session from 6:00 would run into it.
    expect(slotStarts({ ...input, minutes: 45 })).toEqual([]);
    // One that ends exactly at 6:30 leaves 6:30 free.
    const touching = [
      { startsAt: new Date('2026-12-29T12:30:00Z'), endsAt: new Date('2026-12-29T13:00:00Z') },
    ];
    expect(whens(slotStarts({ ...input, busy: touching, minutes: 20 }))[0]).toBe(
      '2026-12-29T13:00:00.000Z',
    );
  });

  it('run over the year end, and up to midnight', () => {
    const late = new Date('2026-12-30T06:30:00Z');
    expect(
      whens(
        slotStarts({
          weekly: [week(4, 23, 24), week(5, 0, 1)],
          changes: [],
          now: late,
          busy: [],
          days: 4,
          minutes: 20,
        }),
      ),
    ).toEqual([
      '2026-12-31T17:30:00.000Z',
      '2026-12-31T18:00:00.000Z',
      '2026-12-31T18:30:00.000Z',
      '2026-12-31T19:00:00.000Z',
    ]);
  });
});
