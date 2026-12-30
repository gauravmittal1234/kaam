import { indiaDate } from '@/lib/india-time';

/**
 * The day somebody meant, from their own words and the day they said them: "on Friday",
 * "tomorrow", "in two weeks", "by the 14th of January". Worked out here and never by an AI. What
 * can mean two days ("next Friday", "early next week") gives none.
 */

const DAYS = 'sunday monday tuesday wednesday thursday friday saturday'.split(' ');
const MONTHS =
  'january february march april may june july august september october november december'.split(
    ' ',
  );
const COUNT: Record<string, number> = {
  a: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  ten: 10,
};
const DAY_MS = 86_400_000;

const add = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

function inMonth(from: string, date: number, month: number): string | null {
  const year = Number(from.slice(0, 4));
  for (const candidate of [year, year + 1]) {
    const day = new Date(Date.UTC(candidate, month, date));
    if (day.getUTCMonth() !== month) return null;
    const text = day.toISOString().slice(0, 10);
    if (text >= from) return text;
  }
  return null;
}

export function dayMeant(words: string, saidAt: Date): string | null {
  const text = words
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ');
  const from = indiaDate(saidAt);
  const found = new Set<string>();
  if (/\b(today|tonight|end of (?:the )?day)\b/.test(text)) found.add(from);
  if (/\bday after tomorrow\b/.test(text)) found.add(add(from, 2));
  else if (/\btomorrow\b/.test(text)) found.add(add(from, 1));

  const month = MONTHS.map((name) => `${name}|${name.slice(0, 3)}`).join('|');
  const numbered =
    new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)? (${month})\\b`).exec(text) ??
    new RegExp(`\\b(${month}) (\\d{1,2})(?:st|nd|rd|th)?\\b`).exec(text);
  if (numbered) {
    const [, a = '', b = ''] = numbered;
    const [date, name] = /^\d/.test(a) ? [a, b] : [b, a];
    const at = MONTHS.findIndex((each) => each.startsWith(name));
    const day = inMonth(from, Number(date), at);
    if (day) found.add(day);
  } else {
    const weekday = new RegExp(`\\b(next |coming |this )?(${DAYS.join('|')})\\b`).exec(text);
    if (weekday?.[1] === 'next ') return null;
    if (weekday) {
      const today = new Date(`${from}T00:00:00Z`).getUTCDay();
      const ahead = (DAYS.indexOf(weekday[2] as string) - today + 7) % 7 || 7;
      found.add(add(from, ahead));
    }
  }
  const later =
    /\b(?:in|within) (\d{1,2}|a|one|two|three|four|five|six|seven|ten) (day|week)s?\b/.exec(text);
  if (later) {
    const count = COUNT[later[1] as string] ?? Number(later[1]);
    found.add(add(from, count * (later[2] === 'week' ? 7 : 1)));
  }
  // Two different days in one sentence: which one it is about is not ours to say.
  return found.size === 1 ? ([...found][0] as string) : null;
}
