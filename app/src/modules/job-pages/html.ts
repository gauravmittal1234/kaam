/**
 * HTML written as text, with everything put into it escaped. The pages are plain documents, not
 * screens of the app: they answer with a true 410 when they are gone, and a reader on a slow
 * phone downloads no framework to read a list.
 */
export class Html {
  constructor(readonly text: string) {}
}

export const escape = (text: string): string =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

type Part = Html | string | number | null | undefined | false | readonly Part[];

function write(part: Part): string {
  if (part === null || part === undefined || part === false) return '';
  if (part instanceof Html) return part.text;
  if (typeof part === 'number') return String(part);
  return typeof part === 'string' ? escape(part) : part.map(write).join('');
}

/** Only for the template itself: every value goes through `write`. */
export const html = (strings: TemplateStringsArray, ...parts: Part[]): Html =>
  new Html(strings.reduce((all, piece, index) => all + write(parts[index - 1]) + piece));

/** Structured data. "<" cannot close the script it stands in. */
export const jsonLd = (data: unknown): Html =>
  new Html(
    `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`,
  );

export const count = (number: number): string => number.toLocaleString('en-IN');
/** "1 job", "1,171 jobs". */
export const many = (number: number, one: string, more = `${one}s`): string =>
  `${count(number)} ${number === 1 ? one : more}`;

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const inIndia = (at: number) => new Date(at + 330 * 60_000);
export const isoDay = (at: number): string => inIndia(at).toISOString().slice(0, 10);
/** "26 December 2026". */
export function longDay(at: number): string {
  const day = inIndia(at);
  return `${day.getUTCDate()} ${MONTHS[day.getUTCMonth()]} ${day.getUTCFullYear()}`;
}
/** "26 Dec", with the year when it is not this one. */
export function shortDay(at: number, now: number): string {
  const day = inIndia(at);
  const year =
    day.getUTCFullYear() === inIndia(now).getUTCFullYear() ? '' : ` ${day.getUTCFullYear()}`;
  return `${day.getUTCDate()} ${MONTHS[day.getUTCMonth()]!.slice(0, 3)}${year}`;
}
/** "2026-12" to "December 2026". */
export const monthName = (month: string): string =>
  `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
export const listed = (names: string[]): string =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

export const percent = (part: number, whole: number): number =>
  whole === 0 ? 0 : Math.round((part / whole) * 100);
/** Never "0%" for some, nor "100%" for most. */
export function share(part: number, whole: number): string {
  const value = percent(part, whole);
  if (part > 0 && value === 0) return 'under 1%';
  return part < whole && value === 100 ? 'over 99%' : `${value}%`;
}
