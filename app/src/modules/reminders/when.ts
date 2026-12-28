import { fromIndiaClock, indiaDate, isDay } from '@/lib/india-time';

/** When a reminder comes. Pure, and safe to import from client components. */

export const REMIND_CHOICES = [
  'tomorrow',
  'three_days',
  'next_week',
  'before_interview',
  'date',
] as const;
export type RemindChoice = (typeof REMIND_CHOICES)[number];
export const NOTE_LIMIT = 200;
/** Every reminder comes at nine in the morning in India. */
const AT = 'T09:00';
const FURTHEST_DAYS = 365;

export const daysFrom = (day: string, count: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10);

const morningOf = (day: string) => fromIndiaClock(`${day}${AT}`) as Date;

/** The first and the last day a person may choose. */
export const dayLimits = (now: Date) => ({
  min: daysFrom(indiaDate(now), 1),
  max: daysFrom(indiaDate(now), FURTHEST_DAYS),
});

/** The morning before an interview. Null when that has passed. */
export function morningBefore(startsAt: Date, now: Date): Date | null {
  const at = morningOf(daysFrom(indiaDate(startsAt), -1));
  return at > now ? at : null;
}

/** The moment for a choice. Null when it cannot be: a day that is not one, or is out of reach. */
export function momentFor(
  choice: RemindChoice,
  { now, day, interviewAt }: { now: Date; day?: string | null; interviewAt?: Date | null },
): Date | null {
  const today = indiaDate(now);
  if (choice === 'tomorrow') return morningOf(daysFrom(today, 1));
  if (choice === 'three_days') return morningOf(daysFrom(today, 3));
  if (choice === 'next_week') return morningOf(daysFrom(today, 7));
  if (choice === 'before_interview') return interviewAt ? morningBefore(interviewAt, now) : null;
  const { min, max } = dayLimits(now);
  return day && isDay(day) && day >= min && day <= max ? morningOf(day) : null;
}
