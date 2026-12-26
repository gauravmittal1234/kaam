import { z } from 'zod';
import {
  JobFeedError,
  type FeedPay,
  type FeedResult,
  type FeedRole,
  type PayInterval,
} from '@/ports/job-feed';

/** Pieces the three board readers share. */

export const LIMITS = {
  externalId: 200,
  title: 300,
  location: 200,
  locations: 30,
  department: 200,
  employmentType: 40,
  url: 1000,
} as const;

/** A board name as the providers issue them: letters, digits, dot, dash, underscore. */
const BOARD_TOKEN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

export function assertBoardToken(token: string): string {
  if (!BOARD_TOKEN.test(token)) {
    throw new JobFeedError('rejected', 'That is not a valid job board name.');
  }
  return encodeURIComponent(token);
}

export const httpsUrl = z
  .string()
  .trim()
  .max(LIMITS.url)
  .refine((value) => {
    try {
      return new URL(value).protocol === 'https:';
    } catch {
      return false;
    }
  }, 'Not an https link.');

export const shortText = (max: number) =>
  z
    .string()
    .nullish()
    .transform((value) => {
      const cleaned = (value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
      return cleaned === '' ? null : cleaned;
    });

export const title = z
  .string()
  .transform((value) => value.replace(/\s+/g, ' ').trim().slice(0, LIMITS.title))
  .refine((value) => value.length > 0, 'No title.');

export function cleanLocations(values: (string | null | undefined)[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const cleaned = (value ?? '').replace(/\s+/g, ' ').trim().slice(0, LIMITS.location);
    const key = cleaned.toLowerCase();
    if (!cleaned || seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= LIMITS.locations) break;
  }
  return out;
}

export function toDate(value: string | number | null | undefined): Date | null {
  if (value === null || value === undefined || value === '') return null;
  const date = new Date(value);
  const year = date.getUTCFullYear();
  return Number.isNaN(date.getTime()) || year < 2000 || year > 2100 ? null : date;
}

const EMPLOYMENT: [RegExp, string][] = [
  [/intern/i, 'Internship'],
  [/contract|freelance|consult/i, 'Contract'],
  [/temp/i, 'Temporary'],
  [/part[\s-]?time/i, 'Part-time'],
  [/full[\s-]?time|permanent|regular/i, 'Full-time'],
];

/** One of five plain labels when the feed's wording is recognisable; otherwise its own words. */
export function employmentType(raw: string | null | undefined): string | null {
  const cleaned = (raw ?? '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;
  for (const [pattern, label] of EMPLOYMENT) if (pattern.test(cleaned)) return label;
  return cleaned.slice(0, LIMITS.employmentType);
}

export function payInterval(raw: string | null | undefined): PayInterval {
  const text = (raw ?? '').toLowerCase();
  if (/hour/.test(text)) return 'hour';
  if (/\bday|daily/.test(text)) return 'day';
  if (/week/.test(text)) return 'week';
  if (/month/.test(text)) return 'month';
  if (/year|annual|annum|salary/.test(text)) return 'year';
  return 'unstated';
}

const MAX_PAY = 2_000_000_000;

/** A pay range only when it has a currency and at least one sensible figure. */
export function pay(input: {
  min: number | null | undefined;
  max: number | null | undefined;
  currency: string | null | undefined;
  interval: PayInterval;
}): FeedPay | null {
  const currency = (input.currency ?? '').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) return null;
  const figure = (value: number | null | undefined) => {
    if (typeof value !== 'number' || !Number.isFinite(value)) return null;
    // Whole units are stored, so the check is made after rounding: 0.4 is not a pay figure.
    const whole = Math.round(value);
    return whole >= 1 && whole <= MAX_PAY ? whole : null;
  };
  let min = figure(input.min);
  let max = figure(input.max);
  if (min === null && max === null) return null;
  if (min !== null && max !== null && min > max) [min, max] = [max, min];
  return { min, max, currency, interval: input.interval };
}

/**
 * Read each posting with its schema. One that does not fit is left out and counted,
 * so a single odd posting never loses the rest of the board.
 */
export function collect<T>(
  items: unknown[],
  schema: z.ZodType<T>,
  normalise: (posting: T) => FeedRole | null,
): FeedResult {
  const roles: FeedRole[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  for (const item of items) {
    const parsed = schema.safeParse(item);
    if (!parsed.success) {
      skipped += 1;
      continue;
    }
    const role = normalise(parsed.data);
    if (!role) continue;
    // The same posting twice in one response is kept once.
    if (seen.has(role.externalId)) continue;
    seen.add(role.externalId);
    roles.push(role);
  }
  return { roles, skipped };
}

export function invalid(provider: string): JobFeedError {
  return new JobFeedError('invalid_response', `The ${provider} response was not a job list.`);
}
