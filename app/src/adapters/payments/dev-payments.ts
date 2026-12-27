import { getPool } from '@/lib/db';
import { first, inSqlTransaction, lockKey } from '@/lib/db/tx';
import type { Charge, ChargeRequest, PaymentsPort, RefundRequest } from '@/ports/payments';

/**
 * A stand-in for a payment service. No card, bank or gateway is involved: "taking" money
 * adds a row to `dev_payments`. It behaves as a real adapter must: the same reference is
 * the same charge or refund, and no more can be given back than was taken. Production
 * refuses to start with it.
 */
export class DevPayments implements PaymentsPort {
  async charge(request: ChargeRequest): Promise<Charge> {
    assertAmount(request.amountMinor);
    await getPool().query(
      `INSERT INTO dev_payments (kind, reference, user_id, amount_paise)
       VALUES ('charge', $1, $2, $3) ON CONFLICT (kind, reference) DO NOTHING`,
      [request.reference, request.userId, request.amountMinor],
    );
    const row = await this.load(request.reference);
    if (!row || row.amount !== request.amountMinor || row.userId !== request.userId) {
      throw new Error('That reference was already charged for another amount or person.');
    }
    return { chargeId: String(row.id), status: 'succeeded' };
  }

  async findCharge(reference: string): Promise<Charge | null> {
    const row = await this.load(reference);
    return row ? { chargeId: String(row.id), status: 'succeeded' } : null;
  }

  async refund(request: RefundRequest): Promise<void> {
    assertAmount(request.amountMinor);
    await inSqlTransaction(async (tx) => {
      await lockKey(tx, `dev-payments:${request.chargeId}`);
      const charge = first(
        await tx.query<{ id: number; amount: number; refunded: number; isDone: boolean }>(
          `SELECT c.id, c.amount_paise AS amount,
                  (SELECT coalesce(sum(r.amount_paise), 0)::int FROM dev_payments r
                   WHERE r.charge_id = c.id) AS refunded,
                  EXISTS (SELECT 1 FROM dev_payments r
                          WHERE r.kind = 'refund' AND r.reference = $2) AS "isDone"
           FROM dev_payments c WHERE c.kind = 'charge' AND c.id::text = $1`,
          [request.chargeId, request.reference],
        ),
      );
      if (!charge) throw new Error('Unknown charge.');
      if (charge.isDone) return;
      if (charge.refunded + request.amountMinor > charge.amount) {
        throw new Error('A refund cannot be more than what is left of the charge.');
      }
      await tx.query(
        `INSERT INTO dev_payments (kind, reference, charge_id, amount_paise)
         VALUES ('refund', $1, $2, $3)`,
        [request.reference, charge.id, request.amountMinor],
      );
    });
  }

  /** Nobody leaves for a payment page here, and no service writes to us. */
  async readReturn(): Promise<null> {
    return null;
  }

  async readNotice(): Promise<null> {
    return null;
  }

  private async load(reference: string) {
    return first(
      await getPool().query<{ id: number; userId: number; amount: number }>(
        `SELECT id, user_id AS "userId", amount_paise AS amount FROM dev_payments
         WHERE kind = 'charge' AND reference = $1`,
        [reference],
      ),
    );
  }
}

function assertAmount(amountMinor: number): void {
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
    throw new Error('Amount must be a positive whole number of minor units.');
  }
}
