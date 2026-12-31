/**
 * Dates and times as people in India read and type them. India is five and a half hours
 * ahead of UTC all year, so the arithmetic is exact and needs no time-zone data, and the
 * words come out the same in every browser. Safe to import anywhere.
 */

const OFFSET_MS = 330 * 60_000;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-12-28T10:30", the clock in India at this moment: what a date-and-time field holds. */
export const indiaClock = (at: Date): string =>
  new Date(at.getTime() + OFFSET_MS).toISOString().slice(0, 16);
/** "2026-12-28", the date in India at this moment. */
export const indiaDate = (at: Date): string => indiaClock(at).slice(0, 10);

/** True for a day that exists, written YYYY-MM-DD. */
export function isDay(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const ms = Date.parse(`${text}T00:00:00Z`);
  return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === text;
}

/** Monday to Friday, for a day written YYYY-MM-DD. */
export const isWeekday = (day: string): boolean =>
  ![0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay());

/** The moment a clock in India shows "2026-12-28T10:30". Null when that is not a real time. */
export function fromIndiaClock(text: string): Date | null {
  const parts = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)$/.exec(text);
  if (!parts || !isDay(parts[1] as string)) return null;
  return new Date(Date.parse(`${text}:00Z`) - OFFSET_MS);
}

/** "Mon 28 Dec 2026", for a day written YYYY-MM-DD. */
export function writeDay(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  return `${DAYS[date.getUTCDay()]} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

const HALF_A_YEAR_MS = 182 * 86_400_000;
/** The year goes without saying: this one, or one so near that no other could be meant. */
const isNear = (day: string, now: Date) =>
  day.slice(0, 4) === indiaDate(now).slice(0, 4) ||
  Math.abs(Date.parse(`${day}T00:00:00Z`) - now.getTime()) < HALF_A_YEAR_MS;

/** "31 Dec", with the year only when it could be mistaken. For a row; a record keeps `writeDay`. */
export function writeShortDay(day: string, now: Date = new Date()): string {
  const words = writeDay(day).slice(4);
  return isNear(day, now) ? words.slice(0, -5) : words;
}

/** "Mon 28 Dec", with the year only when it could be mistaken. */
export const writeNearDay = (day: string, now: Date = new Date()): string =>
  isNear(day, now) ? writeDay(day).slice(0, -5) : writeDay(day);

/** "10:30 am" */
export function writeTime(at: Date): string {
  const [hour, minute] = indiaClock(at).slice(11).split(':').map(Number) as [number, number];
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'am' : 'pm'}`;
}

/** "Mon 28 Dec 2026, 10:30 am". Say "India time" next to it. */
export const writeMoment = (at: Date): string => `${writeDay(indiaDate(at))}, ${writeTime(at)}`;

/** "Mon 28 Dec, 10:30 am", with the year only when it could be mistaken. */
export const writeNearMoment = (at: Date, now: Date = new Date()): string =>
  `${writeNearDay(indiaDate(at), now)}, ${writeTime(at)}`;

/** "today", "tomorrow" or "in 10 days", by the days on a calendar in India. For a later moment. */
export function daysAway(at: Date, now: Date): string {
  const days = Math.round(
    (Date.parse(`${indiaDate(at)}T00:00:00Z`) - Date.parse(`${indiaDate(now)}T00:00:00Z`)) /
      86_400_000,
  );
  return days <= 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
}
