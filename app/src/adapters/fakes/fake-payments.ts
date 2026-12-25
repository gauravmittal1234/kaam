import type { Charge, ChargeRequest, PaymentsPort } from '@/ports/payments';

export interface LedgerEntry {
  type: 'charge' | 'refund';
  chargeId: string;
  userId: number;
  amountMinor: number;
  reference: string;
}

/** An in-memory ledger. No money moves. */
export class FakePayments implements PaymentsPort {
  readonly ledger: LedgerEntry[] = [];
  private counter = 0;

  async charge(request: ChargeRequest): Promise<Charge> {
    if (!Number.isInteger(request.amountMinor) || request.amountMinor <= 0) {
      throw new Error('Amount must be a positive whole number of minor units.');
    }
    this.counter += 1;
    const chargeId = `fake-charge-${this.counter}`;
    this.ledger.push({
      type: 'charge',
      chargeId,
      userId: request.userId,
      amountMinor: request.amountMinor,
      reference: request.reference,
    });
    return { chargeId, status: 'succeeded' };
  }

  async refund(request: { chargeId: string }): Promise<void> {
    const charge = this.ledger.find(
      (entry) => entry.type === 'charge' && entry.chargeId === request.chargeId,
    );
    if (!charge) throw new Error('Unknown charge.');
    if (
      this.ledger.some((entry) => entry.type === 'refund' && entry.chargeId === request.chargeId)
    ) {
      throw new Error('This charge was already refunded.');
    }
    this.ledger.push({ ...charge, type: 'refund', amountMinor: -charge.amountMinor });
  }
}
