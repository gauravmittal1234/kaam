import { fromIndiaClock, isDay } from '@/lib/india-time';
import { HOME_ZONE, zoneAfter } from '@/lib/time-zones';
import { OUTSIDE_DURATIONS, type InterviewFormat } from './types';

/**
 * What can be read, for certain, out of an interview invitation somebody pastes: the day, the
 * time, how long, the link or number, and who sent it. Runs in the browser and guesses nothing:
 * what is not plainly there is left out.
 */
export interface InviteFacts {
  /** "2026-12-28T10:30", the clock in India, or in `zone`. */
  startsAt?: string;
  /** One of `ZONE_NAMES`, when the text names another place's clock. */
  zone?: string;
  durationMinutes?: number;
  format?: InterviewFormat;
  place?: string;
  /** Who they will meet. Never read out of a paste: it comes from who wrote. */
  attendees?: string;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = `(${MONTHS.join('|')})[a-z]*`;
const two = (value: number) => String(value).padStart(2, '0');

function dayIn(text: string, today: string): string | undefined {
  const read = (year: number, month: number, day: number) => {
    const written = `${year}-${two(month)}-${two(day)}`;
    return isDay(written) ? written : undefined;
  };
  const iso = /\b(20\d{2})-(\d{2})-(\d{2})\b/.exec(text);
  if (iso) return read(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  // Day first, as it is written in India.
  const figures = /\b(\d{1,2})[/.](\d{1,2})[/.](20\d{2})\b/.exec(text);
  if (figures) return read(Number(figures[3]), Number(figures[2]), Number(figures[1]));
  const dayFirst = new RegExp(
    `\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\b\\.?,?(?:\\s+(20\\d{2}))?`,
    'i',
  ).exec(text);
  const monthFirst = new RegExp(
    `\\b${MONTH}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(20\\d{2}))?`,
    'i',
  ).exec(text);
  const [name, day, year] = dayFirst
    ? [dayFirst[2], dayFirst[1], dayFirst[3]]
    : monthFirst
      ? [monthFirst[1], monthFirst[2], monthFirst[3]]
      : [];
  if (!name || !day) return undefined;
  const month = MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;
  if (year) return read(Number(year), month, Number(day));
  // No year: the next time that day comes round.
  const thisYear = Number(today.slice(0, 4));
  const soon = read(thisYear, month, Number(day));
  return soon && soon < today ? read(thisYear + 1, month, Number(day)) : soon;
}

interface Clock {
  minutes: number;
  /** Where in the text it stands. */
  start: number;
  end: number;
}
export function timesIn(text: string): Clock[] {
  const found: Clock[] = [];
  const pattern =
    /\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)(?![a-z])|\b([01]?\d|2[0-3]):([0-5]\d)\b(?!\s*(?:am|pm))/gi;
  for (const match of text.matchAll(pattern)) {
    const half = match[3]?.toLowerCase()[0];
    const hour = Number(match[1] ?? match[4]);
    const minute = Number(match[2] ?? match[5] ?? 0);
    if (minute > 59 || (half && (hour < 1 || hour > 12))) continue;
    const day = half ? (hour % 12) + (half === 'p' ? 12 : 0) : hour;
    found.push({
      minutes: day * 60 + minute,
      start: match.index,
      end: match.index + match[0].length,
    });
  }
  return found;
}

function lengthIn(text: string, times: Clock[]): number | undefined {
  const [start, end] = times;
  if (start && end && end.end - start.end < 20 && end.minutes > start.minutes) {
    return end.minutes - start.minutes;
  }
  const said = /\b(\d{1,3})[\s-]*(minutes?|mins?|hours?|hrs?)\b/i.exec(text);
  if (!said) return undefined;
  return Number(said[1]) * (/^h/i.test(said[2] as string) ? 60 : 1);
}

const LINK = /https:\/\/[^\s<>"')\]]+/gi;
const CALL = /zoom|meet\.|teams|webex|whereby|calendly|hangouts|jitsi|livestorm|chime|join/i;

export function readInvite(typed: string, today: string): InviteFacts {
  const facts: InviteFacts = {};
  const links = typed.match(LINK)?.map((link) => link.replace(/[.,;]+$/, '')) ?? [];
  const link = links.find((each) => CALL.test(each)) ?? (links.length === 1 ? links[0] : undefined);
  // The figures in a link are not a day or a time.
  const text = typed.replace(LINK, ' ');
  const day = dayIn(text, today);
  const times = timesIn(text);
  if (day && times[0]) {
    const startsAt = `${day}T${two(Math.floor(times[0].minutes / 60))}:${two(times[0].minutes % 60)}`;
    // "10 am to 11 am EST": the zone stands after the last of them.
    const [first, second] = times;
    const isSpan = second !== undefined && second.start - first.end < 8;
    const zone = zoneAfter(text.slice((isSpan ? second : first).end));
    if (zone !== null && fromIndiaClock(startsAt)) {
      facts.startsAt = startsAt;
      if (zone && zone !== HOME_ZONE) facts.zone = zone;
    }
  }
  const length = lengthIn(text, times);
  if (length && (OUTSIDE_DURATIONS as readonly number[]).includes(length))
    facts.durationMinutes = length;
  if (link) {
    facts.format = 'video';
    facts.place = link;
    return facts;
  }
  const phone = /(?:\+91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b/.exec(text);
  if (phone) {
    facts.format = 'phone';
    facts.place = phone[0].trim();
  }
  return facts;
}
