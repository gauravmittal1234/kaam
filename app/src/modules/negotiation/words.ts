import type { RatePeriod } from '@/lib/engagement';
import { HOME_CURRENCY } from '@/lib/currencies';
import { moneyInWords, shortAmount } from '@/lib/rupees';
import type { OwnOffer } from '@/modules/offers';
import type { PayView } from '@/modules/pay';
import { postedTimes } from './compare';
import { asSentences } from './own-words';
import type { OfferQuestion } from './types';

/**
 * The set sentences a counter is made of. The AI only picks among them; without it, the message
 * on the offer page is put together from the plainest ones as the candidate moves their ask.
 * Safe to import from client components.
 */

export interface Asks {
  fixedYearly: number | null;
  joiningBonus: number | null;
  rate: number | null;
  reasons: string;
}

export const OPENING_TEXT = {
  thank_for_offer: 'Thank you for the offer. I am interested in the role.',
  thank_for_role: 'Thank you for offering me this role. I am interested in it.',
  thank_briefly: 'Thank you for the offer.',
};
export const ASK_TEXT = {
  could_you_offer: (what: string) => `Could you offer ${what}?`,
  would_you_consider: (what: string) => `Would you consider ${what}?`,
  like_to_ask: (what: string) => `I would like to ask for ${what}.`,
};
export const CLOSING_TEXT = {
  talk: 'I am happy to talk it through.',
  hear_back: 'I look forward to hearing from you.',
  none: '',
};
const ratePeriodText = (period: RatePeriod | null) =>
  period === 'project' ? 'for the project' : `a ${period}`;

export function asksText(offer: Pick<OwnOffer, 'ratePeriod' | 'currency'>, asks: Asks): string {
  const say = (amount: number) => shortAmount(amount, offer.currency);
  const parts = [
    asks.fixedYearly && `fixed pay of ${say(asks.fixedYearly)} a year`,
    asks.joiningBonus && `a joining bonus of ${say(asks.joiningBonus)}`,
    asks.rate &&
      `a ${offer.ratePeriod === 'project' ? 'fee' : 'rate'} of ${say(asks.rate)} ${ratePeriodText(offer.ratePeriod)}`,
  ].filter(Boolean);
  return parts.join(' and ');
}

/** What postings state, as sentences. Only pay for the same kind of work and period as the offer. */
export function evidenceFor(offer: OwnOffer, pay: PayView | null, asks: Asks) {
  const wanted = asks.fixedYearly ?? asks.rate;
  const period = offer.engagement === 'full_time' ? 'year' : offer.ratePeriod;
  const times = postedTimes(offer, pay);
  const posting =
    pay?.posted && times !== null
      ? {
          text: `The posting for this role states this pay: ${moneyInWords(pay.posted)}.`,
          top: pay.posted.max === null ? null : pay.posted.max * times,
        }
      : null;
  // Similar roles are counted in rupees only.
  const range =
    offer.currency === HOME_CURRENCY && pay?.range?.period === period ? pay?.range : null;
  const similar = range
    ? {
        text: `${range.postingCount} open postings for similar roles at ${range.companyCount} companies state pay of ${moneyInWords({ min: range.lowInr, max: range.highInr, interval: range.period })}.`,
        top: range.highInr,
      }
    : null;
  // Pay that stops short of the ask does not support it.
  const supports = (top: number | null | undefined) =>
    wanted !== null && top !== null && top !== undefined && wanted <= top;
  return {
    posting,
    similar,
    usable: {
      none: '',
      posting: supports(posting?.top) ? posting!.text : '',
      similar: supports(similar?.top) ? similar!.text : '',
    },
  };
}

/** A sentence about posted pay, and the most it can support. */
export interface PayFact {
  text: string;
  top: number;
}
export function payFactsFor(offer: OwnOffer, pay: PayView | null): PayFact[] {
  const { posting, similar } = evidenceFor(offer, pay, {
    fixedYearly: null,
    joiningBonus: null,
    rate: null,
    reasons: '',
  });
  return [posting, similar].flatMap((fact) =>
    fact && fact.top !== null ? [{ text: fact.text, top: fact.top }] : [],
  );
}

/** The sentences that ask, in the plainest wording. Every word of the reasons is theirs. */
export function plainAsk(
  offer: Pick<OwnOffer, 'ratePeriod' | 'currency'>,
  asks: Asks,
  fact: string | null,
): string {
  return [
    OPENING_TEXT.thank_for_offer,
    ASK_TEXT.would_you_consider(asksText(offer, asks)),
    fact,
    asSentences(asks.reasons),
    CLOSING_TEXT.talk,
  ]
    .filter(Boolean)
    .join(' ');
}

/** The whole message: greeting, the ask, the chosen questions word for word, and the name. */
export function composeCounter(
  ask: string | null,
  questions: OfferQuestion[],
  name: string | null,
): string {
  const parts = ['Hello,', ask ?? 'Thank you for the offer. I am interested in the role.'];
  if (questions.length > 0) {
    parts.push(
      [
        questions.length === 1 ? 'I also have a question:' : 'I also have a few questions:',
        ...questions.map((question) => `- ${question.text}`),
      ].join('\n'),
    );
  }
  parts.push(name ? `Thank you,\n${name}` : 'Thank you');
  return parts.join('\n\n');
}
