import { DevPayments } from '@/adapters/payments/dev-payments';
import type { ChargeRequest, PaymentsPort } from '@/ports/payments';

/** The stand-in payment service, with some of it changed. */
export function paymentsWith(change: Partial<PaymentsPort> = {}): PaymentsPort {
  const real = new DevPayments();
  return {
    charge: (request) => real.charge(request),
    findCharge: (reference) => real.findCharge(reference),
    refund: (request) => real.refund(request),
    readReturn: () => real.readReturn(),
    readNotice: () => real.readNotice(),
    ...change,
  };
}

export const chargeRequest = (change: Partial<ChargeRequest> = {}): ChargeRequest => ({
  userId: 1,
  amountMinor: 49_900,
  currency: 'INR',
  reference: 'session:1',
  description: 'A session',
  returnUrl: 'http://localhost/return',
  cancelUrl: 'http://localhost/cancel',
  ...change,
});
