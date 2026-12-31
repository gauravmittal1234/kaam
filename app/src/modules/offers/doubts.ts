import type { Engagement, PostedPayPeriod, RatePeriod } from '@/lib/engagement';
import { ENGAGEMENT_LABEL, TERM_LABEL } from '@/lib/engagement';
import { outsidePosted, PER_PERIOD } from '@/lib/pay-figures';
import { moneyInWords, shortRupees } from '@/lib/rupees';
import type { OfferTerms } from './types';

/**
 * What a hiring team is asked about once more before an offer goes. Each of these can be right,
 * and each is what a slip of the finger looks like. The form shows them beside the finished page
 * and the server refuses the offer until every one is meant. Safe to import from client
 * components.
 */
export const DOUBTS = [
  'kind',
  'posted',
  'unusual',
  'variable',
  'joining',
  'total',
  'lower',
] as const;
export type DoubtKey = (typeof DOUBTS)[number];
export interface Doubt {
  key: DoubtKey;
  /** What looks odd, with both figures in it. */
  text: string;
  /** Said by the person who ticks it. */
  meant: string;
}

/** What the role itself says. Null for whatever the posting does not say. */
export interface PostedTerms {
  engagement: Engagement | null;
  pay: { low: number | null; high: number | null; interval: PostedPayPeriod } | null;
}

const INTERVALS: readonly string[] = ['year', 'month', 'day', 'project'];
/** A posting's pay as it can be compared here: rupees, for a period an offer can have. */
export function postedTerms(role: {
  engagement: Engagement | null;
  pay: {
    min: number | null;
    max: number | null;
    currency: string | null;
    interval: string | null;
  } | null;
}): PostedTerms {
  const { engagement, pay } = role;
  const isComparable =
    pay !== null &&
    pay.currency === 'INR' &&
    (pay.min !== null || pay.max !== null) &&
    INTERVALS.includes(pay.interval ?? '');
  return {
    engagement,
    pay: isComparable
      ? { low: pay.min, high: pay.max, interval: pay.interval as PostedPayPeriod }
      : null,
  };
}

/** The posted pay for a year of full-time work, also where it was posted by the month. */
export function postedForAYear({ engagement, pay }: PostedTerms) {
  if (!pay) return null;
  if (pay.interval === 'year') return { low: pay.low, high: pay.high };
  if (pay.interval !== 'month' || (engagement !== null && engagement !== 'full_time')) return null;
  return {
    low: pay.low === null ? null : pay.low * 12,
    high: pay.high === null ? null : pay.high * 12,
  };
}

/** Where nothing is posted to compare with: outside these somebody most often mistyped. */
const USUAL: Record<'year' | RatePeriod, { least: number; most: number }> = {
  year: { least: 200_000, most: 20_000_000 },
  month: { least: 15_000, most: 1_000_000 },
  day: { least: 1_000, most: 50_000 },
  project: { least: 10_000, most: 5_000_000 },
};

const total = (terms: OfferTerms) =>
  (terms.fixedYearly ?? 0) + (terms.variableYearly ?? 0) + (terms.joiningBonus ?? 0);

export function doubtsOf(
  terms: OfferTerms,
  { posted, current = null }: { posted: PostedTerms; current?: OfferTerms | null },
): Doubt[] {
  const doubts: Doubt[] = [];
  const isFullTime = terms.engagement === 'full_time';
  if (posted.engagement !== null && posted.engagement !== terms.engagement) {
    const as = TERM_LABEL[terms.engagement].toLowerCase();
    doubts.push({
      key: 'kind',
      text: `The role was posted as ${ENGAGEMENT_LABEL[posted.engagement].toLowerCase()}. This offer is ${isFullTime ? '' : 'a '}${as}.`,
      meant: `Yes, I mean to offer ${isFullTime ? '' : 'a '}${as}${isFullTime ? ' work' : ''}`,
    });
  }

  const period = isFullTime ? 'year' : (terms.ratePeriod ?? 'month');
  const main = isFullTime ? terms.fixedYearly : terms.rate;
  const pay = isFullTime
    ? postedForAYear(posted)
    : posted.pay?.interval === period
      ? posted.pay
      : null;
  const side = outsidePosted(main, pay);
  const what = isFullTime ? 'fixed pay' : period === 'project' ? 'fee' : 'rate';
  const range = pay ? moneyInWords({ min: pay.low, max: pay.high, interval: period }) : '';
  if (side) {
    doubts.push({
      key: 'posted',
      text: `The ${what}, ${shortRupees(main ?? 0)}, is ${side} than the ${range} on the role.`,
      meant: `Yes, I mean to offer ${side} than we posted`,
    });
  } else if (!pay && main && (main < USUAL[period].least || main > USUAL[period].most)) {
    doubts.push({
      key: 'unusual',
      text: `${shortRupees(main)} ${PER_PERIOD[period]} is unusually ${main > USUAL[period].most ? 'high' : 'low'}.`,
      meant: `Yes, I mean ${shortRupees(main)} ${PER_PERIOD[period]}`,
    });
  }

  if (isFullTime) {
    const fixed = terms.fixedYearly ?? 0;
    for (const [key, name, amount] of [
      ['variable', 'variable pay', terms.variableYearly],
      ['joining', 'joining bonus', terms.joiningBonus],
    ] as const) {
      if (!amount || amount * 2 <= fixed) continue;
      doubts.push({
        key,
        text: `The ${name}, ${shortRupees(amount)}, is more than half of the fixed pay, ${shortRupees(fixed)}.`,
        meant: `Yes, I mean a ${name} of ${shortRupees(amount)}`.replace('a variable', 'variable'),
      });
    }
    // Fixed pay already over the top was asked about: the sum says nothing new.
    if (side !== 'more' && outsidePosted(total(terms), pay) === 'more') {
      doubts.push({
        key: 'total',
        text: `With everything in it the first year comes to ${shortRupees(total(terms))}. The role says ${range}.`,
        meant: 'Yes, I mean the whole offer to be above what we posted',
      });
    }
  }

  const isSameKind =
    current !== null &&
    current.engagement === terms.engagement &&
    current.ratePeriod === terms.ratePeriod;
  if (current && isSameKind) {
    const before = isFullTime ? total(current) : (current.rate ?? 0);
    const after = isFullTime ? total(terms) : (terms.rate ?? 0);
    const isFixedLess = (terms.fixedYearly ?? 0) < (current.fixedYearly ?? 0);
    if (after < before || isFixedLess) {
      const [from, to] =
        after < before ? [before, after] : [current.fixedYearly ?? 0, terms.fixedYearly ?? 0];
      doubts.push({
        key: 'lower',
        text: `This is less than the offer they have now: ${shortRupees(to)} ${
          isFullTime ? (after < before ? 'in the first year' : 'fixed') : PER_PERIOD[period]
        }, where it was ${shortRupees(from)}.`,
        meant: 'Yes, I mean to offer less than before',
      });
    }
  }
  return doubts;
}
