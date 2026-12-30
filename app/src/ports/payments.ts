/** Amounts are whole minor units (paise for INR). */
export interface ChargeRequest {
  userId: number;
  amountMinor: number;
  currency: 'INR';
  /**
   * Our own reference for what is being paid for, e.g. "session:123". The same reference is
   * the same charge: asked again, an adapter answers with the first and takes nothing more.
   */
  reference: string;
  /** What the buyer reads on the payment page. */
  description: string;
  /** Where the payment page sends the buyer: after trying to pay, and after turning back. */
  returnUrl: string;
  cancelUrl: string;
}

export interface Charge {
  chargeId: string;
  status: 'succeeded' | 'failed';
}

/** A page of the payment service. The buyer's browser posts these fields to it, and pays there. */
export interface Checkout {
  action: string;
  fields: Record<string, string>;
}

/** Nothing is taken yet: the buyer has to go to `checkout`. `findCharge` says how it went. */
export interface NeedsBuyer {
  status: 'needs_buyer';
  checkout: Checkout;
}

export interface RefundRequest {
  chargeId: string;
  /** All of the charge or part of it. */
  amountMinor: number;
  /** The same reference is the same refund, however often it is asked for. */
  reference: string;
}

/** What a payment service told us by itself. Never proof of payment: ask `findCharge`. */
export interface PaymentNotice {
  /** What it is about, or null when it is nothing of ours. */
  reference: string | null;
  /**
   * payment: something may have been paid. refund_failed: money we gave back did not arrive.
   * Money we pay out would bring its own kinds here.
   */
  kind: 'payment' | 'refund_failed';
}

export interface PaymentsPort {
  charge(request: ChargeRequest): Promise<Charge | NeedsBuyer>;
  /** What became of an earlier `charge`. Null when nothing has been paid. */
  findCharge(reference: string): Promise<Charge | null>;
  refund(request: RefundRequest): Promise<void>;
  /** The buyer came back with these fields. What they paid for, or null if they are not signed. */
  readReturn(fields: Record<string, string>): Promise<string | null>;
  /** A message to our notice address. Null when it is not signed by the service. */
  readNotice(rawBody: string, signature: string): Promise<PaymentNotice | null>;
}
