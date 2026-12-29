import type { PostedPayPeriod } from '@/lib/engagement';
import { formatRupees, parseLakh, parseRupees, rupeesSpelled, shortRupees } from '@/lib/rupees';

/**
 * Pay as people type it here, wherever they type it: a role, an offer, a figure somebody
 * found. A year's pay is typed in lakh, everything else in rupees; whole rupees are what is
 * sent and kept. Forms and the server ask the same questions here. Safe to import from client
 * components.
 */

export const PER_PERIOD: Record<PostedPayPeriod, string> = {
  year: 'a year',
  month: 'a month',
  day: 'a day',
  project: 'for the project',
};

/** Above this it is a slip, most often rupees typed where lakh are asked for. */
export const MOST_POSTED_PAY: Record<PostedPayPeriod, number> = {
  year: 100_000_000,
  month: 10_000_000,
  day: 1_000_000,
  project: 1_000_000_000,
};

/** Under this nobody is paid for that long: most often lakh typed where rupees are asked for. */
export const LEAST_POSTED_PAY: Record<PostedPayPeriod, number> = {
  year: 100_000,
  month: 5_000,
  day: 200,
  project: 1_000,
};

/** What was typed, in whole rupees. Null when empty, NaN when it is not a figure. */
export const readPay = (period: PostedPayPeriod, typed: string): number | null =>
  period === 'year' ? parseLakh(typed) : parseRupees(typed);

/** What is wrong with one figure, in words for the person who typed it. Null when nothing is. */
export function payProblem(period: PostedPayPeriod, rupees: number | null): string | null {
  if (rupees === null) return null;
  const inLakh = period === 'year';
  if (!Number.isInteger(rupees) || rupees < 1) {
    return inLakh
      ? 'Enter pay in lakh a year as a number, like 42 or 42.5.'
      : 'Enter pay in whole rupees, like 9,000.';
  }
  const most = MOST_POSTED_PAY[period];
  const least = LEAST_POSTED_PAY[period];
  if (rupees >= least && rupees <= most) return null;
  return `That is ${rupees > most ? 'more' : 'less'} than ${shortRupees(
    rupees > most ? most : least,
  )} ${PER_PERIOD[period]}. ${
    inLakh
      ? 'Enter pay in lakh: 42 means ₹42,00,000.'
      : rupees > most
        ? 'Check the figure.'
        : 'Enter it in whole rupees.'
  }`;
}

/** Above this many times the bottom, a range is asked about: it is most often a slip. */
const WIDE_RANGE = 2.5;

/**
 * What to ask about a range whose top is far above its bottom, "12 to 180". Null when it is an
 * ordinary one. `likely` is the top with one nought less, where that makes an ordinary range.
 */
export function widePay(
  min: number | null,
  max: number | null,
): { times: number; likely: number | null } | null {
  if (!min || !max || min < 0 || max <= min * WIDE_RANGE) return null;
  const less = max / 10;
  return {
    times: Math.round((max / min) * 10) / 10,
    likely: Number.isInteger(less) && less > min && less <= min * WIDE_RANGE ? less : null,
  };
}

/** The figure read back in full, so that a wrong one shows. */
export function payReadBack(period: PostedPayPeriod, typed: string): string {
  const rupees = readPay(period, typed);
  if (rupees !== null && rupees > 0) return `${formatRupees(rupees)} ${PER_PERIOD[period]}`;
  return period === 'year' ? 'In ₹ lakh, like 42' : 'In ₹, like 9,000';
}

/** Any figure in digits, in words and for how long: what makes a missing nought show. */
export function rupeesInFull(rupees: number, period: PostedPayPeriod): string {
  return period === 'year'
    ? `${formatRupees(rupees)}. ${yearlyInWords(rupees)}`
    : `${formatRupees(rupees)}. ${rupeesSpelled(rupees)} ${PER_PERIOD[period]}.`;
}

/** A year's pay in words and by the month: what makes a wrong unit impossible to miss. */
export const yearlyInWords = (rupees: number): string =>
  `${rupeesSpelled(rupees)} a year. About ${formatRupees(rupees / 12)} a month.`;

/** What a role's own posting says it pays, in whole rupees a year. */
export interface PostedYearly {
  low: number | null;
  high: number | null;
}

/** On which side of the posted range a figure falls. Null inside it, and where none is posted. */
export function outsidePosted(
  rupees: number | null,
  posted: PostedYearly | null,
): 'more' | 'less' | null {
  if (rupees === null || Number.isNaN(rupees) || !posted) return null;
  if (posted.high !== null && rupees > posted.high) return 'more';
  // One figure alone, "From ₹30 lakh", has no upper end to be over.
  return posted.low !== null && rupees < posted.low ? 'less' : null;
}
