import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { resetDatabase } from '@/test/db';
import { chargeRequest } from '@/test/payments';
import { createTestUser } from '@/test/users';
import { DevPayments } from './dev-payments';

let userId: number;
beforeEach(async () => {
  await resetDatabase();
  userId = await createTestUser('payer');
});
afterAll(() => closeDb());

const charge = (reference = 'session:1', amountMinor = 49_900) =>
  new DevPayments().charge(chargeRequest({ userId, amountMinor, reference }));
const rows = async () =>
  (await getPool().query('SELECT kind, amount_paise FROM dev_payments ORDER BY id')).rows;

describe('DevPayments: the stand-in for a payment service', () => {
  it('keeps charges and refunds, and refuses to give back more than was taken', async () => {
    const taken = await charge();
    expect(taken.status).toBe('succeeded');
    const payments = new DevPayments();
    await payments.refund({ chargeId: taken.chargeId, amountMinor: 20_000, reference: 'r1' });
    await payments.refund({ chargeId: taken.chargeId, amountMinor: 29_900, reference: 'r2' });
    expect(await rows()).toEqual([
      { kind: 'charge', amount_paise: 49_900 },
      { kind: 'refund', amount_paise: 20_000 },
      { kind: 'refund', amount_paise: 29_900 },
    ]);
    await expect(
      payments.refund({ chargeId: taken.chargeId, amountMinor: 1, reference: 'r3' }),
    ).rejects.toThrow(/more than/i);
  });

  it('answers the same reference with the same charge, from any process, without charging again', async () => {
    const [a, b] = await Promise.all([charge(), charge()]);
    expect(a.chargeId).toBe(b.chargeId);
    expect(await new DevPayments().findCharge('session:1')).toEqual(a);
    expect(await new DevPayments().findCharge('session:2')).toBeNull();
    expect(await rows()).toHaveLength(1);
    await expect(charge('session:1', 1)).rejects.toThrow(/another amount/i);
  });

  it('gives a refund back once per reference', async () => {
    const { chargeId } = await charge();
    const again = () =>
      new DevPayments().refund({ chargeId, amountMinor: 49_900, reference: 'r1' });
    await Promise.all([again(), again()]);
    await again();
    expect(await rows()).toHaveLength(2);
  });

  it('refuses amounts that are not whole and positive, and unknown charges', async () => {
    await expect(charge('x', 0)).rejects.toThrow(/positive whole/);
    await expect(charge('x', 10.5)).rejects.toThrow(/positive whole/);
    await expect(
      new DevPayments().refund({ chargeId: '999', amountMinor: 5, reference: 'r' }),
    ).rejects.toThrow(/unknown charge/i);
  });
});
