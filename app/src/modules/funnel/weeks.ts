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

export interface DayCount {
  /** YYYY-MM-DD */
  day: string;
  count: number;
}

export interface StreakWeek extends Week {
  days: DayCount[];
}

/**
 * The weeks to draw as a calendar, the current one first: back to the first week something
 * went out in, `length` at most. Weeks before that would only be empty.
 */
export function calendarWeeks(days: string[], now: Date, length: number): StreakWeek[] {
  const counted = countWeeks(days, now, length);
  const first = counted.findIndex((week) => week.count > 0);
  const byDay = new Map<string, number>();
  for (const day of days) byDay.set(day, (byDay.get(day) ?? 0) + 1);
  return counted
    .slice(first === -1 ? -1 : first)
    .map((week) => ({
      ...week,
      days: Array.from({ length: 7 }, (_, index) => {
        const day = addDays(week.monday, index);
        return { day, count: byDay.get(day) ?? 0 };
      }),
    }))
    .reverse();
}

/**
 * Weeks in a row with something sent, up to now. A week that has only begun does not break it:
 * nothing sent yet this week is not a week missed.
 */
export function streakOf(days: string[], now: Date): number {
  const mondays = new Set(days.map(mondayOf));
  let monday = mondayOf(indiaDate(now));
  if (!mondays.has(monday)) monday = addDays(monday, -7);
  let count = 0;
  while (mondays.has(monday)) {
    count += 1;
    monday = addDays(monday, -7);
  }
  return count;
}
