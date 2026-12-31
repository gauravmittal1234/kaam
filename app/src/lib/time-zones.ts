import { indiaClock } from './india-time';

/**
 * Clocks of other places, for a time somebody was given in one of them. Rolish keeps and shows
 * India time; this only reads what was typed. Safe to import anywhere.
 */
export const HOME_ZONE = 'India';
const ZONES: Record<string, string> = {
  [HOME_ZONE]: 'Asia/Kolkata',
  'London (UK)': 'Europe/London',
  'Dublin (Ireland)': 'Europe/Dublin',
  'Berlin (Central Europe)': 'Europe/Berlin',
  'Paris (Central Europe)': 'Europe/Paris',
  'Amsterdam (Central Europe)': 'Europe/Amsterdam',
  'Warsaw (Central Europe)': 'Europe/Warsaw',
  'Bucharest (Eastern Europe)': 'Europe/Bucharest',
  'Tel Aviv (Israel)': 'Asia/Jerusalem',
  'Riyadh (Saudi Arabia)': 'Asia/Riyadh',
  'Dubai (UAE)': 'Asia/Dubai',
  'Singapore (SGT)': 'Asia/Singapore',
  'Hong Kong': 'Asia/Hong_Kong',
  'Tokyo (Japan)': 'Asia/Tokyo',
  'Sydney (Australia Eastern)': 'Australia/Sydney',
  'Auckland (New Zealand)': 'Pacific/Auckland',
  'New York (US Eastern)': 'America/New_York',
  'Toronto (Canada Eastern)': 'America/Toronto',
  'Chicago (US Central)': 'America/Chicago',
  'Denver (US Mountain)': 'America/Denver',
  'San Francisco (US Pacific)': 'America/Los_Angeles',
  'Seattle (US Pacific)': 'America/Los_Angeles',
  'São Paulo (Brazil)': 'America/Sao_Paulo',
  UTC: 'UTC',
};
export const ZONE_NAMES = Object.keys(ZONES);
export const isZone = (name: string): boolean => Object.hasOwn(ZONES, name);

const CLOCK = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

/** What the clock of a zone shows at a moment, as if it were UTC, in milliseconds. */
function shown(at: number, timeZone: string): number {
  const part = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
    })
      .formatToParts(at)
      .map(({ type, value }) => [type, Number(value)]),
  ) as Record<'year' | 'month' | 'day' | 'hour' | 'minute', number>;
  return Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute);
}

/** The clock in India when the clock of `zone` shows `clock`. Null for no time or no such zone. */
export function toIndiaClock(clock: string, zone: string): string | null {
  const timeZone = Object.hasOwn(ZONES, zone) ? ZONES[zone] : undefined;
  const wanted = CLOCK.test(clock) ? Date.parse(`${clock}:00Z`) : Number.NaN;
  if (!timeZone || Number.isNaN(wanted)) return null;
  // Twice: the first guess may stand on the other side of a change to summer time.
  let at = wanted;
  for (let step = 0; step < 2; step += 1) at += wanted - shown(at, timeZone);
  return indiaClock(new Date(at));
}

/** Letters after a time. CST is left out: it is Chicago's and China's. */
const LETTERS: [RegExp, string][] = [
  [/^(?:IST|India)\b|^(?:GMT|UTC)\s*\+\s*0?5:?30/, HOME_ZONE],
  [/^(?:GMT|UTC)\b(?!\s*[+-])/, 'UTC'],
  [/^BST\b/, 'London (UK)'],
  [/^CES?T\b/, 'Berlin (Central Europe)'],
  [/^E[SD]?T\b/, 'New York (US Eastern)'],
  [/^M[SD]T\b/, 'Denver (US Mountain)'],
  [/^(?:CT|CDT)\b/, 'Chicago (US Central)'],
  [/^P[SD]?T\b/, 'San Francisco (US Pacific)'],
  [/^SGT\b/, 'Singapore (SGT)'],
  [/^GST\b/, 'Dubai (UAE)'],
  [/^JST\b/, 'Tokyo (Japan)'],
  [/^AE[SD]T\b/, 'Sydney (Australia Eastern)'],
];
/**
 * The zone written straight after a time. Undefined: none is written. Null: one is, and it is
 * not known which.
 */
export function zoneAfter(text: string): string | null | undefined {
  const next = text.replace(/^[\s(,]+/, '');
  const known = LETTERS.find(([pattern]) => pattern.test(next));
  if (known) return known[1];
  return /^(?:[A-Z]{2,4}T\b|(?:GMT|UTC)\s*[+-])/.test(next) ? null : undefined;
}
