import { getPool } from '@/lib/db';
import { first } from '@/lib/db/tx';
import type { Payout, PayoutRequest, PayoutsPort } from '@/ports/payouts';

/** A UPI address that starts like this is refused, so that a failed payout can be tried. */
export const REFUSED_UPI = 'refused';

/**
 * A stand-in for a payout service. No bank is involved: "sending" adds a row to `dev_payouts`,
 * without the destination. The same reference is the same payout. Production refuses to start
 * with it.
 */
export class DevPayouts implements PayoutsPort {
  readonly isReal = false;

  async send({ reference, amountMinor, destination }: PayoutRequest): Promise<Payout> {
    if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
      throw new Error('Amount must be a positive whole number of minor units.');
    }
    const isRefused = destination.kind === 'upi' && destination.address.startsWith(REFUSED_UPI);
    await getPool().query(
      `INSERT INTO dev_payouts (reference, amount_paise, is_refused)
       VALUES ($1, $2, $3) ON CONFLICT (reference) DO NOTHING`,
      [reference, amountMinor, isRefused],
    );
    const payout = await this.find(reference);
    if (!payout) throw new Error('The stand-in payout was not saved.');
    return payout;
  }

  async find(reference: string): Promise<Payout | null> {
    const row = first(
      await getPool().query<{ id: number; isRefused: boolean }>(
        `SELECT id, is_refused AS "isRefused" FROM dev_payouts WHERE reference = $1`,
        [reference],
      ),
    );
    return row ? { payoutId: String(row.id), status: row.isRefused ? 'failed' : 'arrived' } : null;
  }
}
