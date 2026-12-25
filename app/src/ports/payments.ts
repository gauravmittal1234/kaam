/** Amounts are whole minor units (paise for INR). */
export interface ChargeRequest {
  userId: number;
  amountMinor: number;
  currency: 'INR';
  /** Our own reference for what is being paid for, e.g. "session:123". */
  reference: string;
}

export interface Charge {
  chargeId: string;
  status: 'succeeded' | 'failed';
}

export interface PaymentsPort {
  charge(request: ChargeRequest): Promise<Charge>;
  refund(request: { chargeId: string }): Promise<void>;
}
