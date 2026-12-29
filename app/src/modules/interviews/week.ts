import { writeDay } from '@/lib/india-time';

/** Days and times on a calendar, as the clock in India. Plain text sums: safe anywhere. */

/** The hours a picker shows. Any other time is typed. */
export const FIRST_HOUR = 9;
/** People with a job are often free only after it. */
export const LAST_HOUR = 21;
export const STEP_MINUTES = 30;

export const addDays = (day: string, count: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10);

/** "2026-12-28T11:15", from "2026-12-28T10:30" and 45. */
export const addMinutes = (clock: string, count: number): string =>
  new Date(Date.parse(`${clock}:00Z`) + count * 60_000).toISOString().slice(0, 16);

/** The Monday on or before a day. */
export function mondayOf(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return addDays(day, -((weekday + 6) % 7));
}

export const daysFrom = (day: string, count: number): string[] =>
  Array.from({ length: count }, (_, index) => addDays(day, index));

/** "09:00", "09:30" and so on, up to the last hour. */
export const TIMES: readonly string[] = Array.from(
  { length: ((LAST_HOUR - FIRST_HOUR) * 60) / STEP_MINUTES },
  (_, index) => {
    const minutes = FIRST_HOUR * 60 + index * STEP_MINUTES;
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  },
);

/** "10:30 am", from "10:30". */
export function clockWords(time: string): string {
  const [hour = 0, minute = 0] = time.split(':').map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'am' : 'pm'}`;
}

/** "Mon", "28", "Dec", from a day. */
export function dayParts(day: string): { weekday: string; date: string; month: string } {
  const [weekday = '', date = '', month = ''] = writeDay(day).split(' ');
  return { weekday, date, month };
}

/** "28 Dec to 3 Jan". */
export function spanOfDays(from: string, to: string): string {
  const [first, last] = [dayParts(from), dayParts(to)];
  return first.month === last.month
    ? `${first.date} to ${last.date} ${last.month}`
    : `${first.date} ${first.month} to ${last.date} ${last.month}`;
}
