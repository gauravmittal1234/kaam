import { getConfig } from './config';

/**
 * off: no payment service. stand_in: entries in our own database. test: Razorpay's test mode, its
 * real pages with pretend money. live: real money.
 */
export type PaymentsMode = 'off' | 'stand_in' | 'test' | 'live';

export function paymentsMode(): PaymentsMode {
  const { adapters, razorpay } = getConfig();
  if (adapters.payments === 'off') return 'off';
  if (adapters.payments === 'fake') return 'stand_in';
  return razorpay?.isLive ? 'live' : 'test';
}

/** The buyer pays on a page of the payment service, and may turn back or start over. */
export const isPaidElsewhere = (): boolean => ['test', 'live'].includes(paymentsMode());
