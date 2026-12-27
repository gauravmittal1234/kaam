import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { getLogger } from '@/lib/logger';
import type { NeedsBuyer } from '@/ports/payments';
import { resetDatabase } from '@/test/db';
import { chargeRequest } from '@/test/payments';
import { FakeRazorpay, sign } from '@/test/razorpay';
import { RazorpayPayments } from './razorpay';

const SECRET = 'key-secret-for-tests';
const HOOK = 'hook-secret-for-tests';
let service: FakeRazorpay;
let payments: RazorpayPayments;

const connect = (over: object = {}) =>
  new RazorpayPayments({
    keyId: 'rzp_test_abc',
    keySecret: SECRET,
    webhookSecret: HOOK,
    merchantName: 'Rolish',
    logger: getLogger(),
    fetch: service.fetch,
    ...over,
  });

beforeEach(async () => {
  await resetDatabase();
  service = new FakeRazorpay();
  payments = connect();
});
afterAll(() => closeDb());

async function open(change = {}): Promise<string> {
  const answer = (await payments.charge(chargeRequest(change))) as NeedsBuyer;
  expect(answer.status).toBe('needs_buyer');
  return answer.checkout.fields.order_id!;
}

describe('asking for a payment', () => {
  it('sends the buyer to Razorpay with one order, and no secret or personal detail', async () => {
    const answer = (await payments.charge(chargeRequest())) as NeedsBuyer;
    expect(answer.checkout.action).toBe('https://api.razorpay.com/v1/checkout/embedded');
    expect(answer.checkout.fields).toEqual({
      key_id: 'rzp_test_abc',
      order_id: service.orders[0]!.id,
      amount: '49900',
      currency: 'INR',
      name: 'Rolish',
      description: 'A session',
      callback_url: 'http://localhost/return',
      cancel_url: 'http://localhost/cancel',
    });
    expect(service.orders[0]!.receipt.length).toBeLessThanOrEqual(40);
  });

  it('opens the same order again for the same reference, also when pressed twice at once', async () => {
    const both = await Promise.all([open(), open()]);
    expect(new Set([...both, await open()]).size).toBe(1);
    expect(await open({ reference: 'session:2' })).not.toBe(both[0]);
  });

  it('finds the order again when Razorpay’s answer was lost', async () => {
    service.lose = 'POST orders';
    await expect(payments.charge(chargeRequest())).rejects.toThrow('did not answer');
    expect(await open()).toBe(service.orders[0]!.id);
    expect(service.orders).toHaveLength(1);
  });

  it('asks for nothing more once it is paid, and refuses another amount', async () => {
    const paid = service.pay(await open());
    expect(await payments.charge(chargeRequest())).toEqual({
      status: 'succeeded',
      chargeId: paid.id,
    });
    await expect(payments.charge(chargeRequest({ amountMinor: 100 }))).rejects.toThrow('another');
  });

  it('says what went wrong without repeating Razorpay’s words or our key', async () => {
    payments = connect({ fetch: async () => service.fetch('https://api.razorpay.com/v1/x', {}) });
    const error = await payments.charge(chargeRequest()).catch((thrown: unknown) => thrown);
    expect(String(error)).toContain('status 404 (BAD_REQUEST_ERROR)');
    expect(String(error)).not.toMatch(/4111|secret/);
  });
});

describe('finding out how it went', () => {
  it('is nothing before a payment, and nothing after a failed one', async () => {
    expect(await payments.findCharge('session:1')).toBeNull();
    const order = await open();
    expect(await payments.findCharge('session:1')).toBeNull();
    service.pay(order, 'failed');
    expect(await payments.findCharge('session:1')).toBeNull();
    const paid = service.pay(order);
    expect((await payments.findCharge('session:1'))?.chargeId).toBe(paid.id);
  });

  it('takes money the bank has only set aside', async () => {
    const paid = service.pay(await open(), 'authorized');
    expect((await payments.findCharge('session:1'))?.chargeId).toBe(paid.id);
    expect(paid.status).toBe('captured');
  });

  it.each([{ amount: 100 }, { currency: 'USD' }, { status: 'refunded' }])(
    'does not count a payment with %o',
    async (change) => {
      service.pay(await open(), 'captured', change);
      expect(await payments.findCharge('session:1')).toBeNull();
    },
  );

  it('keeps test orders and real ones apart', async () => {
    service.pay(await open());
    expect(await connect({ keyId: 'rzp_live_abc' }).findCharge('session:1')).toBeNull();
  });
});

describe('what comes back', () => {
  it('a return counts only with a right signature over an order of ours', async () => {
    const paid = service.pay(await open());
    const fields = service.signedReturn(paid, SECRET);
    expect(await payments.readReturn(fields)).toBe('session:1');
    const wrong = [
      {},
      { ...fields, razorpay_signature: '' },
      { ...fields, razorpay_signature: 'f'.repeat(64) },
      { ...fields, razorpay_payment_id: 'pay_other000' },
      service.signedReturn(paid, 'another'),
      service.signedReturn({ ...paid, order_id: 'order_unknown' }, SECRET),
    ];
    for (const item of wrong) expect(await payments.readReturn(item)).toBeNull();
  });

  it('a notice counts only when signed over the exact body', async () => {
    const order = await open();
    const body = JSON.stringify({
      event: 'payment.captured',
      payload: { payment: { entity: { order_id: order } } },
    });
    expect(await payments.readNotice(body, sign(body, HOOK))).toEqual({
      reference: 'session:1',
      isRefundFailure: false,
    });
    expect(await payments.readNotice(`${body} `, sign(body, HOOK))).toBeNull();
    expect(await payments.readNotice(body, sign(body, SECRET))).toBeNull();
    expect(await connect({ webhookSecret: undefined }).readNotice(body, sign(body, ''))).toBeNull();
    const failed = body.replace('payment.captured', 'refund.failed');
    expect(await payments.readNotice(failed, sign(failed, HOOK))).toMatchObject({
      isRefundFailure: true,
    });
    expect((await payments.readNotice('[]', sign('[]', HOOK)))?.reference).toBeNull();
  });
});

describe('giving money back', () => {
  it('gives each refund once, however often it is asked for', async () => {
    const { id: chargeId } = service.pay(await open());
    const refund = { chargeId, amountMinor: 20_000, reference: 'refund:7' };
    service.lose = 'POST payments/:id/refund';
    await expect(payments.refund(refund)).rejects.toThrow('did not answer');
    await payments.refund(refund);
    await payments.refund({ ...refund, reference: 'refund:8' });
    expect(service.refunds.map((item) => item.amount)).toEqual([20_000, 20_000]);
    expect(service.keys[0]).toMatch(/^[A-Za-z0-9_-]{10,}$/);
    await expect(payments.refund({ ...refund, reference: 'refund:9' })).rejects.toThrow('400');
  });

  it('says so when our balance at Razorpay is too low, and sends it once money is there', async () => {
    const { id: chargeId } = service.pay(await open());
    const refund = { chargeId, amountMinor: 20_000, reference: 'refund:7' };
    service.balance = 19_410;
    await expect(payments.refund(refund)).rejects.toThrow('balance is too low');
    service.balance = 40_000;
    await payments.refund(refund);
    expect(service.refunds).toHaveLength(1);
  });

  it('tries again under a new key when Razorpay itself failed the refund', async () => {
    const { id: chargeId } = service.pay(await open());
    const refund = { chargeId, amountMinor: 20_000, reference: 'refund:7' };
    await payments.refund(refund);
    service.refunds[0]!.status = 'failed';
    await payments.refund(refund);
    expect(new Set(service.keys).size).toBe(2);
  });
});

it('keeps no name, card or bank detail', async () => {
  await open();
  const { rows } = await getPool().query('SELECT * FROM payment_orders');
  expect(Object.keys(rows[0] as object).sort()).toEqual([
    'amount_paise',
    'created_at',
    'id',
    'is_live',
    'order_id',
    'provider',
    'receipt',
    'reference',
    'updated_at',
  ]);
});
