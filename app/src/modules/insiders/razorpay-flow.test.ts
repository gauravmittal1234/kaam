import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as notice } from '@/app/api/payments/razorpay/notice/route';
import { POST as comeBack } from '@/app/api/payments/razorpay/return/[sessionId]/route';
import { RazorpayPayments } from '@/adapters/payments/razorpay';
import { resetConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import { getLogger } from '@/lib/logger';
import { overridePorts, resetPorts } from '@/ports/registry';
import { FakeRazorpay, sign } from '@/test/razorpay';
import { checkPayment, holdSlot, payForSession, releaseHold } from './booking';
import { getSession } from './sessions';
import { runInsiderUpkeep } from './upkeep';
import { resetDatabase } from '@/test/db';
import { makeInsiderWorld, NOW, sessionRow, SLOT, type InsiderWorld } from './testing';

const SECRET = 'key-secret-for-tests';
const HOOK = 'hook-secret-for-tests';
let service: FakeRazorpay;
let sent: { subject: string }[];

let w: InsiderWorld;
let id: number;
beforeEach(async () => {
  await resetDatabase();
  w = await makeInsiderWorld();
  vi.stubEnv('PAYMENTS_ADAPTER', 'razorpay');
  vi.stubEnv('RAZORPAY_KEY_ID', 'rzp_test_abc');
  vi.stubEnv('RAZORPAY_KEY_SECRET', SECRET);
  vi.stubEnv('RAZORPAY_WEBHOOK_SECRET', HOOK);
  resetConfig();
  service = new FakeRazorpay();
  sent = [];
  overridePorts({
    notify: { send: async (notice) => void sent.push(notice) },
    payments: new RazorpayPayments({
      keyId: 'rzp_test_abc',
      keySecret: SECRET,
      webhookSecret: HOOK,
      merchantName: 'Rolish',
      logger: getLogger(),
      fetch: service.fetch,
    }),
  });
  ({ sessionId: id } = await holdSlot(
    w.asha,
    { insiderId: w.insiderId, minutes: 20, startsAt: SLOT.toISOString(), note: '' },
    { now: NOW },
  ));
});

afterEach(() => {
  vi.unstubAllEnvs();
  resetConfig();
  resetPorts();
});
afterAll(() => closeDb());

const pay = async (now = NOW) => {
  const checkout = await payForSession(w.asha, id, { agreed: true }, { now });
  return checkout!.fields.order_id!;
};
const status = async () => (await sessionRow(id)).status;
const late = (hours: number) => new Date(NOW.getTime() + hours * 60 * 60_000);

async function returned(fields: Record<string, string>, sessionId = id) {
  const response = await comeBack(
    new Request('http://localhost/back', { method: 'POST', body: new URLSearchParams(fields) }),
    { params: Promise.resolve({ sessionId: String(sessionId) }) },
  );
  expect(response.status).toBe(303);
  return new URL(response.headers.get('location')!).searchParams.get('payment');
}
async function noticed(event: string, order: string, secret = HOOK) {
  const body = JSON.stringify({ event, payload: { order: { entity: { id: order } } } });
  const response = await notice(
    new Request('http://localhost/notice', {
      method: 'POST',
      body,
      headers: { 'x-razorpay-signature': sign(body, secret) },
    }),
  );
  return response.status;
}
const queued = async () =>
  (await getPool().query(`SELECT payload FROM jobs WHERE kind = 'insiders.check_payment'`)).rows;

describe('paying for a session on Razorpay’s page', () => {
  it('books it when the candidate comes back, once, whoever tells us first', async () => {
    const order = await pay();
    expect(await status()).toBe('held');
    const paid = service.pay(order);
    expect(await returned(service.signedReturn(paid, SECRET))).toBe('booked');
    expect(await returned(service.signedReturn(paid, SECRET))).toBe('booked');
    expect(await noticed('order.paid', order)).toBe(200);
    expect(await checkPayment(id)).toBe('already');
    expect(await sessionRow(id)).toMatchObject({ status: 'confirmed', charge_id: paid.id });
    expect(sent.filter((mail) => mail.subject.startsWith('Your session is booked'))).toHaveLength(
      1,
    );
  });

  it('believes no browser: an unsigned return, or one for another session, books nothing', async () => {
    const paid = service.pay(await pay());
    expect(await returned({ razorpay_payment_id: paid.id })).toBe('failed');
    expect(await returned(service.signedReturn(paid, 'guess'))).toBe('failed');
    expect(await returned(service.signedReturn(paid, SECRET), id + 1)).toBe('failed');
    expect(await status()).toBe('held');
  });

  it('believes no signature alone: Razorpay’s records decide', async () => {
    const paid = service.pay(await pay(), 'failed');
    expect(await returned(service.signedReturn(paid, SECRET))).toBe('checking');
    expect(await status()).toBe('held');
    expect(await queued()).toEqual([{ payload: { sessionId: id } }]);
  });

  it('a notice books one look, and a forged one is refused', async () => {
    const order = await pay();
    expect(await noticed('payment.captured', order, 'guess')).toBe(400);
    expect(await queued()).toEqual([]);
    expect(await noticed('payment.captured', order)).toBe(200);
    expect(await noticed('order.paid', order)).toBe(200);
    expect(await noticed('order.paid', 'order_unknown')).toBe(200);
    expect(await queued()).toHaveLength(1);
  });

  it('can be left and started again with the same order, and given up', async () => {
    const order = await pay();
    expect(await getSession(w.asha, id, { now: NOW })).toMatchObject({ isPaymentChecking: false });
    expect(await pay()).toBe(order);
    await releaseHold(w.asha, id, { now: NOW });
    expect(await status()).toBe('expired');
  });

  it('is not given up when it was paid in another tab', async () => {
    service.pay(await pay());
    await expect(releaseHold(w.asha, id, { now: NOW })).rejects.toThrow('is booked');
    expect(await status()).toBe('confirmed');
  });

  it('is found by the background run when nobody told us', async () => {
    service.pay(await pay());
    await runInsiderUpkeep({ now: late(1) });
    expect(await status()).toBe('confirmed');
  });

  it('a payment days late goes back whole, and the candidate is told', async () => {
    const order = await pay();
    await runInsiderUpkeep({ now: late(1) });
    expect(await status()).toBe('expired');
    await expect(pay(late(1))).rejects.toThrow('ran out');
    const paid = service.pay(order);
    await runInsiderUpkeep({ now: late(50) });
    expect(service.refunds).toMatchObject([{ payment: paid.id, amount: paid.amount }]);
    expect(await status()).toBe('expired');
    expect(sent.map((mail) => mail.subject)).toContain('Your payment came too late, and goes back');
  });

  it('asks about an ended hold ever less often, and stops', async () => {
    await pay();
    await runInsiderUpkeep({ now: late(2) });
    const looks = () => service.requests.filter((item) => item.endsWith('/payments')).length;
    const before = looks();
    await runInsiderUpkeep({ now: late(3) });
    expect(looks()).toBe(before);
    await runInsiderUpkeep({ now: late(9) });
    expect(looks()).toBe(before + 1);
    await runInsiderUpkeep({ now: late(100) });
    await runInsiderUpkeep({ now: late(200) });
    expect(looks()).toBe(before + 2);
  });

  it('says so when the payment page cannot be opened, and nothing hangs', async () => {
    service.lose = 'POST orders';
    await expect(pay()).rejects.toThrow('nothing was paid');
    expect(await pay()).toMatch(/^order_/);
  });
});
