import { BOOKING_DAYS, MIN_NOTICE_HOURS, SLOT_STEP_MINUTES } from './constants';

/**
 * Clock and calendar for sessions. Everyone reads times in India (Asia/Kolkata), which is
 * five and a half hours ahead of UTC all year, with no summer time. So the arithmetic is
 * exact and needs no time-zone data, and the words come out the same in every browser.
 * Nothing here reads the clock: `now` is always given. Safe to import anywhere.
 */

const INDIA_OFFSET_MS = 330 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

export interface WeeklyHours {
  /** 1 is Monday, 7 is Sunday. */
  weekday: number;
  /** Minutes after midnight in India. The end is not included, and may be 1440. */
  startMinute: number;
  endMinute: number;
}
export interface AvailabilityChange {
  /** YYYY-MM-DD, a date in India. */
  onDate: string;
  /** True: extra time. False: time taken away, which wins. */
  isAvailable: boolean;
  startMinute: number;
  endMinute: number;
}
export interface Busy {
  startsAt: Date;
  endsAt: Date;
}
interface Range {
  start: number;
  end: number;
}

const utcOf = (date: string) => Date.parse(`${date}T00:00:00Z`);
const dateOfUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** The date in India at this moment. */
export const indiaDateOf = (at: Date): string => dateOfUtc(at.getTime() + INDIA_OFFSET_MS);
/** The moment a clock in India shows this many minutes after midnight on that date. */
export const indiaInstant = (date: string, minute: number): Date =>
  new Date(utcOf(date) - INDIA_OFFSET_MS + minute * 60_000);
export const addDays = (date: string, days: number): string =>
  dateOfUtc(utcOf(date) + days * DAY_MS);
/** 1 is Monday, 7 is Sunday. */
export const weekdayOf = (date: string): number => new Date(utcOf(date)).getUTCDay() || 7;

/** Insiders are paid on Mondays, from ten in the morning in India. */
const PAYDAY = { weekday: 1, minute: 10 * 60 };
/** The payout day that began last. Everything settled before it is due. */
export function lastPayday(now: Date): Date {
  const today = indiaDateOf(now);
  const at = indiaInstant(addDays(today, PAYDAY.weekday - weekdayOf(today)), PAYDAY.minute);
  return at <= now ? at : new Date(at.getTime() - 7 * DAY_MS);
}
export const nextPayday = (now: Date): Date => new Date(lastPayday(now).getTime() + 7 * DAY_MS);

export function isRealDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const ms = utcOf(date);
  return !Number.isNaN(ms) && dateOfUtc(ms) === date;
}

function joined(ranges: Range[]): Range[] {
  const out: Range[] = [];
  for (const range of [...ranges].sort((a, b) => a.start - b.start)) {
    const last = out.at(-1);
    if (last && range.start <= last.end) last.end = Math.max(last.end, range.end);
    else out.push({ ...range });
  }
  return out;
}

/** The hours open on one date: the week's, plus extra, minus what was taken away. */
export function openRanges(
  date: string,
  weekly: WeeklyHours[],
  changes: AvailabilityChange[],
): Range[] {
  const weekday = weekdayOf(date);
  const range = (hours: { startMinute: number; endMinute: number }) => ({
    start: hours.startMinute,
    end: hours.endMinute,
  });
  const today = changes.filter((change) => change.onDate === date);
  let open = joined([
    ...weekly.filter((hours) => hours.weekday === weekday).map(range),
    ...today.filter((change) => change.isAvailable).map(range),
  ]);
  for (const gone of today.filter((change) => !change.isAvailable).map(range)) {
    open = open.flatMap((part) =>
      [
        { start: part.start, end: Math.min(part.end, gone.start) },
        { start: Math.max(part.start, gone.end), end: part.end },
      ].filter((left) => left.start < left.end),
    );
  }
  return open;
}

/** Every time a session of this length could start, earliest first. */
export function slotStarts(input: {
  weekly: WeeklyHours[];
  changes: AvailabilityChange[];
  minutes: number;
  now: Date;
  busy: Busy[];
  days?: number;
}): Date[] {
  const earliest = input.now.getTime() + MIN_NOTICE_HOURS * 60 * 60_000;
  const today = indiaDateOf(input.now);
  const slots: Date[] = [];
  for (let day = 0; day <= (input.days ?? BOOKING_DAYS); day += 1) {
    const date = addDays(today, day);
    for (const open of openRanges(date, input.weekly, input.changes)) {
      for (let at = open.start; at + input.minutes <= open.end; at += SLOT_STEP_MINUTES) {
        const start = indiaInstant(date, at);
        const end = start.getTime() + input.minutes * 60_000;
        const isTaken = input.busy.some(
          (busy) => busy.startsAt.getTime() < end && start.getTime() < busy.endsAt.getTime(),
        );
        if (start.getTime() >= earliest && !isTaken) slots.push(start);
      }
    }
  }
  return slots;
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const WEEKDAY_NAMES = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

/** "7:00 pm" for 1140 minutes after midnight; 1440 is "12:00 am". */
export function formatMinute(minute: number): string {
  const hour = Math.floor(minute / 60) % 24;
  const rest = String(minute % 60).padStart(2, '0');
  return `${hour % 12 || 12}:${rest} ${hour < 12 ? 'am' : 'pm'}`;
}
/** "Sat 2 Jan" */
export function formatDate(date: string): string {
  const [, month, day] = date.split('-').map(Number) as [number, number, number];
  return `${DAYS[weekdayOf(date) - 1]} ${day} ${MONTHS[month - 1]}`;
}
export function formatTime(at: Date): string {
  const minutes = Math.floor((at.getTime() - indiaInstant(indiaDateOf(at), 0).getTime()) / 60_000);
  return formatMinute(minutes);
}
/** "Sat 2 Jan, 7:00 pm". Always a time in India. */
export const formatWhen = (at: Date): string => `${formatDate(indiaDateOf(at))}, ${formatTime(at)}`;
