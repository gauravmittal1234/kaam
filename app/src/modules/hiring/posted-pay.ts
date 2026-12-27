import type { PostedPayPeriod } from '@/lib/engagement';
import { formatRupees, parseLakh, parseRupees, shortRupees } from '@/lib/rupees';

/**
 * The pay a company publishes with a role. A year's pay is typed in lakh, everything else in
 * rupees; whole rupees are what is sent and kept. The form and the server ask the same
 * question here. Safe to import from client components.
 */

const PER: Record<PostedPayPeriod, string> = {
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
  if (rupees <= most) return null;
  return `That is more than ${shortRupees(most)} ${PER[period]}. ${
    inLakh ? 'Enter pay in lakh: 42 means ₹42,00,000.' : 'Check the figure.'
  }`;
}

/** The figure read back in full, so that a wrong one shows. */
export function payReadBack(period: PostedPayPeriod, typed: string): string {
  const rupees = readPay(period, typed);
  if (rupees !== null && rupees > 0) return `${formatRupees(rupees)} ${PER[period]}`;
  return period === 'year' ? 'In ₹ lakh, like 42' : 'In ₹, like 9,000';
}
