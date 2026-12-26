import { expect, it } from 'vitest';
import { formatClock, formatWhen, parsePageId } from './format';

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
