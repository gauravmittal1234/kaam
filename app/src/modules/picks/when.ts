import { fromIndiaClock, indiaClock, indiaDate, isWeekday, writeDay } from '@/lib/india-time';

/** From eight in the morning in India. After noon it is no longer a morning email. */
const FROM = '08:00';
const UNTIL = '12:00';

const startOf = (day: string) => fromIndiaClock(`${day}T${FROM}`)!;
const dayAfter = (day: string) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** The day to pick for and when it began, or null outside a weekday morning in India. */
export function morningAt(now: Date): { day: string; start: Date } | null {
  const [day, time] = indiaClock(now).split('T') as [string, string];
  if (!isWeekday(day) || time < FROM || time >= UNTIL) return null;
  return { day, start: startOf(day) };
}

/** The first morning that somebody who turns it on now can hear from us: "Thu 31 Dec 2026". */
export function firstMorning(turnedOnAt: Date): string {
  let day = indiaDate(turnedOnAt);
  while (!isWeekday(day) || startOf(day) <= turnedOnAt) day = dayAfter(day);
  return writeDay(day);
}
