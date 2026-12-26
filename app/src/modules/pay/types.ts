import type { workKindOf } from '@/lib/engagement';
import type { FeedPay } from '@/ports/job-feed';
import type { LicensedPayRange } from '@/ports/pay-data';

/** Shapes, limits and words for pay research. Safe to import from client components. */

/** Fewer postings than this, or fewer companies, and no range is shown. */
export const MIN_POSTINGS = 5;
export const MIN_COMPANIES = 3;
/** Older postings than this are not evidence of what is paid now. */
export const MAX_AGE_DAYS = 365;
export const PAY_NOTES_PER_ROLE = 20;
export const MAX_RUPEES = 2_000_000_000;

export const PAY_PERIODS = ['year', 'month', 'day', 'project'] as const;
export type PayPeriod = (typeof PAY_PERIODS)[number];
export const PAY_PERIOD_LABEL: Record<PayPeriod, string> = {
  year: 'a year',
  month: 'a month',
  day: 'a day',
  project: 'for the project',
};

export interface ComparablePosting {
  roleId: number;
  title: string;
  companyName: string;
  places: string[];
  /** Exactly as that posting states it. */
  pay: FeedPay;
  /** The day it was posted, or first seen when the posting gives no date. */
  datedAt: Date;
  isDateFirstSeen: boolean;
  url: string;
}

export interface PayRange {
  /** Whole rupees for one `period`: the lowest and the highest figure any of them states. */
  lowInr: number;
  highInr: number;
  period: 'year' | 'month' | 'day';
  postingCount: number;
  companyCount: number;
  oldest: Date;
  newest: Date;
  /** The newest of them, at most thirty. */
  postings: ComparablePosting[];
  /** Some state pay by the month, and were counted as twelve months. */
  hasMonthly: boolean;
}

export interface PayNote {
  id: number;
  lowInr: number;
  highInr: number;
  period: PayPeriod;
  /** Typed by the candidate. Show as text only. */
  source: string;
  addedAt: Date;
}

/** Why there is no range. */
export type NoRange =
  /** Too few comparable postings state pay. */
  | { reason: 'too_few'; found: number; companies: number }
  /** The title or the place could not be read well enough to compare. */
  | { reason: 'unclear' }
  /** A one-off project: a fee depends on the work, so fees are not compared. */
  | { reason: 'project' }
  /** Set beside an offer for another kind of work. */
  | { reason: 'other_work' };

export interface PayView {
  roleId: number;
  /** What this posting says; null when it says nothing. Never an estimate. */
  posted: FeedPay | null;
  /** The kind of work that pay is for. Pay is compared only within one kind. */
  workKind: ReturnType<typeof workKindOf>;
  /** What was compared, in words: "Senior product roles in Bengaluru". Null when unclear. */
  basis: string | null;
  range: PayRange | null;
  noRange: NoRange | null;
  licensed: LicensedPayRange | null;
  notes: PayNote[];
}
