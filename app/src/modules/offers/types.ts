import { HOME_CURRENCY } from '@/lib/currencies';
import { payProblem } from '@/lib/pay-figures';
import { monthsText, type RatePeriod, type WorkTerm } from '@/lib/engagement';
import { formatRupees, moneyInWords, shortRupees } from '@/lib/rupees';

/** Shapes, limits and sums for offers. Whole rupees. Safe to import from client components. */

export type OfferSource = 'rolish' | 'outside';
export type OfferStatus = 'open' | 'accepted' | 'declined' | 'withdrawn' | 'replaced';

export const MAX_AMOUNT = 1_000_000_000;
/** A part of a year's pay other than the fixed one: small sums are real, tiny ones are a slip. */
const PART_LIMITS = { least: 1_000, most: 100_000_000 };
export function partProblem(what: string, rupees: number | null): string | null {
  if (rupees === null || rupees === 0) return null;
  if (!Number.isInteger(rupees)) return `Enter the ${what} in lakh as a number, like 6 or 1.5.`;
  if (rupees >= PART_LIMITS.least && rupees <= PART_LIMITS.most) return null;
  return `Check the ${what}: ${shortRupees(rupees)} does not look right. Enter it in lakh: 6 means ₹6,00,000.`;
}

/** What is wrong with the figures of an offer. The form and the server ask the same question. */
export function amountsProblem(terms: OfferTerms): string | null {
  if (terms.currency !== HOME_CURRENCY) return abroadProblem(terms);
  if (terms.engagement !== 'full_time') {
    if (!terms.rate || !terms.ratePeriod) return 'Enter the rate and what it is for.';
    return payProblem(terms.ratePeriod, terms.rate);
  }
  if (!terms.fixedYearly) return 'Enter the fixed pay for a year, in lakh.';
  return (
    payProblem('year', terms.fixedYearly) ??
    partProblem('variable pay', terms.variableYearly) ??
    partProblem('joining bonus', terms.joiningBonus)
  );
}

/** What a currency's usual pay is, is not known here: only what is no amount at all is refused. */
function abroadProblem(terms: OfferTerms): string | null {
  const isYearly = terms.engagement === 'full_time';
  if (!(isYearly ? terms.fixedYearly : terms.rate)) {
    return isYearly ? 'Enter the fixed pay for a year.' : 'Enter the rate and what it is for.';
  }
  if (!isYearly && !terms.ratePeriod) return 'Enter the rate and what it is for.';
  const all = [terms.fixedYearly, terms.variableYearly, terms.joiningBonus, terms.rate];
  return all.every((amount) => amount === null || Number.isInteger(amount))
    ? null
    : 'Enter each amount as a whole number, like 150,000.';
}

/** An amount of an offer in its own currency, never rounded: "₹48 lakh", "US$150,000". */
export const offerMoney = (terms: Pick<OfferTerms, 'currency'>, amount: number): string =>
  moneyInWords({ min: amount, max: amount, currency: terms.currency });

/** What a year comes to in a month. Rupees in full, as a salary slip has them: "₹4,00,000". */
export const offerMonthly = (terms: Pick<OfferTerms, 'currency'>, amount: number): string =>
  terms.currency === 'INR' ? formatRupees(amount) : offerMoney(terms, amount);

/**
 * Parts out of all proportion, which no team means: variable pay over twice the fixed pay, a
 * joining bonus over a whole year of it. Asked of what a team offers here, not of what a
 * candidate writes down about an offer from elsewhere.
 */
export function sharesProblem(
  terms: Pick<OfferTerms, 'fixedYearly' | 'variableYearly' | 'joiningBonus'>,
): string | null {
  const { fixedYearly: fixed, variableYearly: variable, joiningBonus: joining } = terms;
  if (!fixed) return null;
  if (variable && variable > fixed * 2) {
    return `Check the variable pay: ${shortRupees(variable)} is more than twice the fixed pay, ${shortRupees(fixed)}. Enter it in lakh: 6 means ₹6,00,000.`;
  }
  if (joining && joining > fixed) {
    return `Check the joining bonus: ${shortRupees(joining)} is more than a whole year of fixed pay, ${shortRupees(fixed)}. Enter it in lakh: 2 means ₹2,00,000.`;
  }
  return null;
}

/** The same day a year later, for days written YYYY-MM-DD. */
const aYearAfter = (day: string) => `${Number(day.slice(0, 4)) + 1}${day.slice(4)}`;

/** What is wrong with the days of an offer. Days are YYYY-MM-DD, so they sort as text. */
export function startProblem(startDate: string | null, today: string): string | null {
  if (startDate === null) return null;
  if (startDate < today) return 'The start date has passed. Choose a day from today on.';
  if (startDate > aYearAfter(today)) return 'The start date is more than a year away. Check it.';
  return null;
}
export function answerByProblem(
  answerBy: string | null,
  startDate: string | null,
  today: string,
): string | null {
  if (answerBy === null) return null;
  if (answerBy < today) return 'Choose an answer-by date that has not passed.';
  if (answerBy > aYearAfter(today)) return 'The answer-by date is more than a year away. Check it.';
  if (startDate !== null && answerBy > startDate) {
    return 'The answer-by date is after the start date. They have to answer before they start.';
  }
  return null;
}

/** Everything a team's offer is checked for, by the form and again by the server. */
export function teamOfferProblem(
  offer: OfferTerms & { startDate: string | null; answerBy: string | null },
  today: string,
): string | null {
  return (
    amountsProblem(offer) ??
    (offer.engagement === 'full_time' ? sharesProblem(offer) : null) ??
    startProblem(offer.startDate, today) ??
    answerByProblem(offer.answerBy, offer.startDate, today)
  );
}

/** True when nothing in the terms has changed: sending them again would tell somebody of no change. */
export function isSameOffer(
  a: OfferTerms & Pick<Offer, 'startDate' | 'answerBy' | 'note'>,
  b: OfferTerms & Pick<Offer, 'startDate' | 'answerBy' | 'note'>,
): boolean {
  return (
    [
      'engagement',
      'currency',
      'fixedYearly',
      'variableYearly',
      'joiningBonus',
      'esopText',
      'rate',
      'ratePeriod',
      'lengthMonths',
      'startDate',
      'answerBy',
      'note',
    ] as const
  ).every((key) => a[key] === b[key]);
}
export const ESOP_LIMIT = 1000;
export const NOTE_LIMIT = 2000;
export const MAX_OFFERS_PER_APPLICATION = 30;
export const OUTSIDE_PER_CANDIDATE = 100;

/** Said wherever an offer is made, shown or answered. */
export const NOT_A_CONTRACT =
  'An offer on Rolish is not a signed contract. It records what the company says it will offer. The terms that count are in the letter or contract you both sign.';

/** What is on offer. Full-time terms are by the year; contract and project terms are a rate. */
export interface OfferTerms {
  engagement: WorkTerm;
  /** Whole units of it, never converted. A team's offer is always in rupees. */
  currency: string;
  fixedYearly: number | null;
  variableYearly: number | null;
  joiningBonus: number | null;
  /** In the company's own words. Never given a value here. */
  esopText: string;
  rate: number | null;
  ratePeriod: RatePeriod | null;
  lengthMonths: number | null;
}

/** What both sides see. Text fields are typed by people: show as text only. */
export interface Offer extends OfferTerms {
  id: number;
  source: OfferSource;
  status: OfferStatus;
  applicationId: number | null;
  companyName: string;
  roleTitle: string;
  /** Days, YYYY-MM-DD. */
  startDate: string | null;
  answerBy: string | null;
  note: string;
  createdAt: Date;
  answeredAt: Date | null;
  /** The answer-by day has ended in India and nobody answered. */
  isPastDue: boolean;
}
export interface OwnOffer extends Offer {
  /** Null: a company that is not on Rolish. */
  companyId: number | null;
  pitchId: number | null;
  /** Rolish has not finished reviewing the company: the offer cannot be accepted for now. */
  isOnHold: boolean;
  /** The hiring team was sent a notice of the answer. False on an answered offer: it reached nobody. */
  isTeamTold: boolean;
}
export interface TeamOffer extends Offer {
  madeBy: string | null;
}

export interface BreakdownLine {
  key: 'fixed' | 'variable' | 'joining' | 'esop' | 'rate';
  label: string;
  certainty: 'fixed' | 'not_guaranteed' | 'once' | 'not_cash' | 'while_working';
  /** The figure or the company's words, as shown. */
  text: string;
  yearly: number | null;
  monthly: number | null;
  meaning: string;
}
export interface Breakdown {
  lines: BreakdownLine[];
  total: { label: string; amount: number } | null;
}

/**
 * What an offer adds up to on paper, before tax, and which parts are fixed. Fixed pay can
 * have provident fund or gratuity inside it, so no part here is called cash or guaranteed.
 */
export function breakdownOf(terms: OfferTerms): Breakdown {
  if (terms.engagement !== 'full_time') return rateBreakdown(terms);
  const lines: BreakdownLine[] = [];
  const { fixedYearly: fixed, variableYearly: variable, joiningBonus: joining, esopText } = terms;
  if (fixed !== null) {
    lines.push({
      key: 'fixed',
      label: 'Fixed pay',
      certainty: 'fixed',
      text: `${offerMoney(terms, fixed)} a year`,
      yearly: fixed,
      monthly: Math.round(fixed / 12),
      meaning:
        terms.currency === HOME_CURRENCY
          ? 'Paid while you work there, before tax. Ask what is inside it: provident fund or gratuity counted here makes the monthly amount you receive smaller.'
          : 'Paid while you work there, before tax. Ask what is taken off it each month.',
    });
  }
  if (variable) {
    lines.push({
      key: 'variable',
      label: 'Variable pay',
      certainty: 'not_guaranteed',
      text: `${offerMoney(terms, variable)} a year`,
      yearly: variable,
      monthly: null,
      meaning: 'Depends on targets. It can pay less than this, or nothing.',
    });
  }
  if (joining) {
    lines.push({
      key: 'joining',
      label: 'Joining bonus',
      certainty: 'once',
      text: offerMoney(terms, joining),
      yearly: joining,
      monthly: null,
      meaning: 'Paid once. Ask whether you have to pay it back if you leave early.',
    });
  }
  if (esopText) {
    lines.push({
      key: 'esop',
      label: 'ESOP',
      certainty: 'not_cash',
      text: esopText,
      yearly: null,
      monthly: null,
      meaning: 'Not cash, and not counted in any total here. Rolish does not put a value on it.',
    });
  }
  return {
    lines,
    total:
      fixed === null
        ? null
        : {
            label: variable
              ? 'First-year pay on paper, if variable pays in full'
              : 'First-year pay on paper',
            amount: fixed + (variable ?? 0) + (joining ?? 0),
          },
  };
}

function rateBreakdown(terms: OfferTerms): Breakdown {
  const { rate, ratePeriod, lengthMonths, esopText, currency } = terms;
  if (rate === null || ratePeriod === null) return { lines: [], total: null };
  const lines: BreakdownLine[] = [
    {
      key: 'rate',
      label: ratePeriod === 'project' ? 'Project fee' : 'Rate',
      certainty: 'while_working',
      text: moneyInWords({ min: rate, max: rate, currency, interval: ratePeriod }),
      yearly: null,
      monthly: ratePeriod === 'month' ? rate : null,
      meaning:
        ratePeriod === 'project'
          ? 'Ask when it is paid, and what counts as finished.'
          : ratePeriod === 'day'
            ? 'Paid for days worked. Ask how many days a month they expect.'
            : terms.engagement === 'contract'
              ? 'Paid while the contract runs. Ask what notice ends it early.'
              : 'Paid while you work there. Ask how many hours a week they expect.',
    },
  ];
  if (esopText) {
    lines.push({
      key: 'esop',
      label: 'ESOP',
      certainty: 'not_cash',
      text: esopText,
      yearly: null,
      monthly: null,
      meaning: 'Not cash, and not counted in any total here. Rolish does not put a value on it.',
    });
  }
  const total =
    ratePeriod === 'project'
      ? { label: 'For the whole project', amount: rate }
      : ratePeriod === 'month' && lengthMonths
        ? {
            label:
              lengthMonths === 1
                ? 'If you work the month'
                : `If you work all ${monthsText(lengthMonths)}`,
            amount: rate * lengthMonths,
          }
        : null;
  return { lines, total };
}
