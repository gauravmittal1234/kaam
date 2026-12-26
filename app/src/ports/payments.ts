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
}

export interface Charge {
  chargeId: string;
  status: 'succeeded' | 'failed';
}

export interface RefundRequest {
  chargeId: string;
  /** All of the charge or part of it. */
  amountMinor: number;
  /** The same reference is the same refund, however often it is asked for. */
  reference: string;
}

export interface PaymentsPort {
  charge(request: ChargeRequest): Promise<Charge>;
  /** What became of an earlier `charge` whose answer was lost. Null when it never arrived. */
  findCharge(reference: string): Promise<Charge | null>;
  refund(request: RefundRequest): Promise<void>;
}
