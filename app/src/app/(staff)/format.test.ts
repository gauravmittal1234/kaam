import { expect, it } from 'vitest';
import { formatAge, formatClock, formatWhen, groupByDay, parsePageId } from './format';

const NOW = new Date('2026-12-27T06:30:00Z');
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

it('says how long is left, and plainly when the time has passed', () => {
  expect(formatClock(at(95), NOW)).toEqual({ text: '1 h 35 min left', isLate: false });
  expect(formatClock(at(20), NOW)).toEqual({ text: '20 min left', isLate: false });
  expect(formatClock(at(60 * 50), NOW)).toEqual({ text: '2 days 2 h left', isLate: false });
  expect(formatClock(at(-1), NOW)).toEqual({ text: 'Overdue by 1 min', isLate: true });
  expect(formatClock(at(-60 * 26), NOW)).toEqual({ text: 'Overdue by 1 day 2 h', isLate: true });
});

it('shows times in India', () => {
  expect(formatWhen(NOW)).toMatch(/27 Dec.*12:00 pm/i);
});

it('reads an id from an address, or nothing', () => {
  expect(parsePageId('100')).toBe(100);
  for (const bad of ['0', '-1', '1e3', 'abc', '99999999999', undefined, ['1']]) {
    expect(parsePageId(bad)).toBeNull();
  }
});

it('says how old something is in one unit', () => {
  expect(formatAge(at(-5), NOW)).toBe('5 min');
  expect(formatAge(at(-60 * 5 - 20), NOW)).toBe('5 h');
  expect(formatAge(at(-60 * 25), NOW)).toBe('1 day');
  expect(formatAge(at(-60 * 24 * 3), NOW)).toBe('3 days');
});

it('puts the record in days as they are in India, newest first', () => {
  // 00:10 on the 27th in India is still the 26th in London.
  const items = ['2026-12-27T06:00:00Z', '2026-12-26T18:40:00Z', '2026-12-26T10:00:00Z']
    .concat('2026-12-20T10:00:00Z')
    .map((text) => ({ createdAt: new Date(text) }));
  expect(groupByDay(items, NOW).map(({ label, items: day }) => [label, day.length])).toEqual([
    ['Today', 2],
    ['Yesterday', 1],
    ['Sunday, 20 December', 1],
  ]);
});
