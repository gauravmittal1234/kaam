import type { OwnOffer } from '@/modules/offers';
import type { PayView } from '@/modules/pay';

/** The one place that decides whether pay in postings may be set against an offer. */

/** The posting is for the same kind of work as the offer. False when the posting does not say. */
export const isSameWork = (offer: OwnOffer, pay: PayView): boolean =>
  pay.workKind === offer.engagement;

/**
 * The pay view for an offer. When the posting is for another kind of work, so are the
 * roles it was compared with, and none of that says anything about this offer.
 */
export const payForOffer = (offer: OwnOffer, pay: PayView): PayView =>
  isSameWork(offer, pay)
    ? pay
    : { ...pay, basis: null, range: null, licensed: null, noRange: { reason: 'other_work' } };

/**
 * What to multiply posted pay by to set it against the offer: 1 for the same period, 12
 * for a monthly salary against a yearly one. Null when they cannot be compared. A fee for
 * a project depends on the work, so it is compared with nothing.
 */
export function postedTimes(offer: OwnOffer, pay: PayView | null): 1 | 12 | null {
  const posted = pay?.posted;
  if (!posted || posted.currency !== 'INR' || offer.currency !== 'INR' || !isSameWork(offer, pay))
    return null;
  if (offer.engagement === 'full_time') {
    return posted.interval === 'year' ? 1 : posted.interval === 'month' ? 12 : null;
  }
  return offer.ratePeriod !== 'project' && posted.interval === offer.ratePeriod ? 1 : null;
}
