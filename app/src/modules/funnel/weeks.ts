import { indiaDate } from '@/lib/india-time';

/** Weeks as people in India count them: Monday to Sunday, on India's clock. */

const DAY_MS = 86_400_000;
const addDays = (day: string, count: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + count * DAY_MS).toISOString().slice(0, 10);

/** The Monday of the week a day (YYYY-MM-DD) is in. */
export function mondayOf(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return addDays(day, -((weekday + 6) % 7));
}

export interface Week {
  /** Its Monday, YYYY-MM-DD. */
  monday: string;
  count: number;
}

/** How many of these days fall in each of the last `length` weeks, the current one last. */
export function countWeeks(days: string[], now: Date, length: number): Week[] {
  const current = mondayOf(indiaDate(now));
  const weeks = Array.from({ length }, (_, index) => ({
    monday: addDays(current, -7 * (length - 1 - index)),
    count: 0,
  }));
  const byMonday = new Map(weeks.map((week) => [week.monday, week]));
  for (const day of days) {
    const week = byMonday.get(mondayOf(day));
    if (week) week.count += 1;
  }
  return weeks;
}
