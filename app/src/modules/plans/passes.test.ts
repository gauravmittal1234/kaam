import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RazorpayPayments } from '@/adapters/payments/razorpay';
import { POST as notice } from '@/app/api/payments/razorpay/notice/route';
import { POST as comeBack } from '@/app/api/payments/razorpay/pass/[passId]/route';
import { resetConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import { getLogger } from '@/lib/logger';
import { runInsiderUpkeep } from '@/modules/insiders/upkeep';
import { accountBalance, ledgerTotals, listRefundsToSend } from '@/modules/ledger';
import { listPaymentProblems, retryProblem, settleByHand } from '@/modules/payment-problems';
import { overridePorts, resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { FakeRazorpay, sign } from '@/test/razorpay';
import { getAllowance } from './allowance';
import {
  answerRefund,
  askForRefund,
  buyPass,
  checkPass,
  getOpenPurchase,
  getPass,
  listPasses,
  loadPass,
  refundChoices,
} from './passes';
import { days, joinedAt, makeCompany, NOW, openPlans } from './testing';
import { fixPassPayment, runPlansUpkeep } from './upkeep';

const MONTH = { plan: 'candidate-30', pricePaise: 999_00 };
const QUARTER = { plan: 'candidate-90', pricePaise: 2_499_00 };
const SECRET = 'key-secret-for-tests';
const HOOK = 'hook-secret-for-tests';

let asha: number;
let sent: { to: string; subject: string; body: string }[];
beforeEach(async () => {
  await resetDatabase();
  openPlans();
  sent = [];
  overridePorts({ notify: { send: async (mail) => void sent.push(mail as (typeof sent)[0]) } });
  asha = await joinedAt('asha');
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetConfig();
  resetPorts();
});
afterAll(() => closeDb());

const me = () => ({ userId: asha });
const buy = (input: object = MONTH, now = NOW) => buyPass(asha, me(), input, { now });
const left = async (now = NOW) => (await getAllowance(me(), 'pitch', { now })).left;
async function books() {
  expect(await ledgerTotals()).toEqual({ sumPaise: 0, unbalanced: 0 });
  const of = async (name: 'gateway' | 'unearned' | 'revenue' | 'refunds_due') =>
    (await accountBalance(name)) / 100;
  return {
    gateway: await of('gateway'),
    unearned: await of('unearned'),
    revenue: await of('revenue'),
    due: await of('refunds_due'),
  };
}

describe('buying, with the stand-in payments', () => {
  it('starts at once and runs to the end of its last day', async () => {
    const { passId, checkout } = await buy();
    expect(checkout).toBeNull();
    expect(await loadPass(passId)).toMatchObject({
      status: 'active',
      isLive: false,
      endsAt: new Date('2027-03-12T18:30:00Z'), // midnight in India, after 30 whole days
      extras: { pitch: 12, prep: 5 },
    });
    expect(await left()).toBe(17);
    expect(await books()).toEqual({ gateway: 999, unearned: -999, revenue: 0, due: 0 });
    expect(sent.map((mail) => mail.subject)).toEqual(['Your 30-day pass is on']);
    expect(sent[0]!.body).toContain('until the end of Fri 12 Mar 2027');
    expect(sent[0]!.body).toContain('does not renew');
    expect(sent[0]!.body).toContain('(test payment)');
  });

  it('adds time and uses when bought again', async () => {
    const first = await buy();
    const second = await buy(QUARTER, days(10));
    const ends = (await loadPass(first.passId))!.endsAt!;
    expect((await loadPass(second.passId))!.endsAt).toEqual(days(90, ends));
    expect(await left(days(10))).toBe(50);
    expect(await listPasses(me())).toHaveLength(2);
  });

  it('refuses another price, another side’s pass, and any while plans are off', async () => {
    await expect(buy({ ...MONTH, pricePaise: 100 })).rejects.toThrow(/price has changed/);
    await expect(buy({ plan: 'hiring-30', pricePaise: 2_999_00 })).rejects.toThrow(/not found/);
    await expect(buy({ plan: 'nothing', pricePaise: 1 })).rejects.toThrow(/not found/);
    openPlans(null);
    await expect(buy()).rejects.toThrow(/not found/);
    openPlans();
    vi.stubEnv('PAYMENTS_ADAPTER', 'off');
    resetConfig();
    await expect(buy()).rejects.toThrow('Passes are not on sale yet.');
    expect((await getPool().query('SELECT 1 FROM plan_passes')).rowCount).toBe(0);
  });

  it('brings them back to a page of work only', async () => {
    const { passId } = await buy({ ...MONTH, back: '/pitches/new?role=104' });
    expect((await loadPass(passId))?.backTo).toBe('/pitches/new?role=104');
    for (const back of ['https://bad.example', '//bad.example', '/account', '/prep/new?x=1']) {
      const other = await buy({ ...MONTH, back });
      expect((await loadPass(other.passId))?.backTo).toBeNull();
    }
  });

  it('stops after ten purchases in a day', async () => {
    for (let n = 0; n < 10; n += 1) await buy();
    await expect(buy()).rejects.toThrow('10 purchases in 24 hours');
    await buy(MONTH, days(2));
  });

  it('shows a pass to its owner only, and a team’s to the team', async () => {
    const { passId } = await buy();
    const other = await joinedAt('dev');
    const companyId = await makeCompany('Lantern');
    const priya = await joinedAt('priya', { companyId });
    expect(await getPass({ userId: other }, passId)).toBeNull();
    expect(await getPass({ companyId }, passId)).toBeNull();
    const team = await buyPass(
      priya,
      { companyId },
      { plan: 'hiring-30', pricePaise: 2_999_00 },
      { now: NOW },
    );
    expect(await getPass({ companyId }, team.passId)).not.toBeNull();
    expect(await getPass({ userId: priya }, team.passId)).toBeNull();
    expect((await getAllowance({ companyId }, 'role_post', { now: NOW })).left).toBe(20);
  });
});

describe('after buying', () => {
  it('reminds once before the end, then books the price as earned, and never charges again', async () => {
    const { passId } = await buy();
    const ends = (await loadPass(passId))!.endsAt!;
    sent.length = 0;
    await runPlansUpkeep({ now: days(-6, ends) });
    expect(sent).toEqual([]);
    await runPlansUpkeep({ now: days(-4, ends) });
    await runPlansUpkeep({ now: days(-3, ends) });
    expect(sent.map((mail) => mail.subject)).toEqual(['Your 30-day pass ends on Fri 12 Mar 2027']);
    expect(sent[0]!.body).toContain('Nothing renews and nothing is charged.');
    await runPlansUpkeep({ now: ends });
    await runPlansUpkeep({ now: days(40, ends) });
    expect(await books()).toEqual({ gateway: 999, unearned: 0, revenue: -999, due: 0 });
    expect((await getPool().query('SELECT 1 FROM dev_payments')).rowCount).toBe(1);
  });

  it('does not remind when another pass follows', async () => {
    const { passId } = await buy();
    await buy(MONTH, days(1));
    sent.length = 0;
    await runPlansUpkeep({ now: days(-2, (await loadPass(passId))!.endsAt!) });
    expect(sent).toEqual([]);
  });
});

describe('refunds by staff', () => {
  it('gives back the days that are left, ends the pass, and moves the next one up', async () => {
    const first = await buy();
    const second = await buy(MONTH, days(1));
    const before = (await loadPass(second.passId))!.endsAt!;
    await askForRefund(me(), first.passId, { now: days(10) });
    const pass = (await loadPass(first.passId))!;
    const choices = await refundChoices(pass, { now: days(10) });
    expect(choices).toEqual({ daysLeft: 20, wholePaise: 999_00, sharePaise: 666_00 });
    await answerRefund(first.passId, 'share', { expectPaise: 666_00, now: days(10) });
    expect(await loadPass(first.passId)).toMatchObject({
      status: 'refunded',
      refundPaise: 666_00,
      endsAt: days(10),
    });
    expect((await loadPass(second.passId))!.endsAt).toEqual(days(-20, before));
    expect(await books()).toEqual({ gateway: 1998, unearned: -999, revenue: -333, due: -666 });
    await runPlansUpkeep({ now: days(10) });
    await runPlansUpkeep({ now: days(10) });
    expect(await books()).toEqual({ gateway: 1332, unearned: -999, revenue: -333, due: 0 });
    expect(sent.at(-1)!.subject).toBe('₹666 goes back to you');
    await expect(
      answerRefund(first.passId, 'whole', { expectPaise: 999_00, now: days(11) }),
    ).rejects.toThrow(/not one to refund/);
  });

  it('gives back all of it, also after the pass has ended', async () => {
    const { passId } = await buy();
    await runPlansUpkeep({ now: days(40) });
    await answerRefund(passId, 'whole', { expectPaise: 999_00, now: days(41) });
    expect(await books()).toEqual({ gateway: 999, unearned: 0, revenue: 0, due: -999 });
    await expect(
      answerRefund(passId, 'share', { expectPaise: 1, now: days(41) }),
    ).rejects.toThrow();
  });

  it('refuses an amount staff did not see, and can say no', async () => {
    const { passId } = await buy();
    await askForRefund(me(), passId, { now: NOW });
    await expect(
      answerRefund(passId, 'share', { expectPaise: 5_00, now: days(3) }),
    ).rejects.toThrow(/amount has changed/);
    await answerRefund(passId, 'none', { expectPaise: 0, now: days(3) });
    expect(await loadPass(passId)).toMatchObject({ status: 'active', refundPaise: null });
    expect(sent.at(-1)!.subject).toBe('About the refund you asked for');
    await expect(askForRefund(me(), passId)).rejects.toThrow(/have an answer/);
    await expect(askForRefund({ userId: asha + 1 }, passId)).rejects.toThrow(/not found/);
  });
});

describe('paying on Razorpay’s page', () => {
  let service: FakeRazorpay;
  beforeEach(() => {
    // The routes go by the clock on the wall, so plans have to be open today.
    vi.stubEnv('PLANS_OPEN_FROM', '2026-12-01');
    vi.stubEnv('PAYMENTS_ADAPTER', 'razorpay');
    vi.stubEnv('RAZORPAY_KEY_ID', 'rzp_test_abc');
    vi.stubEnv('RAZORPAY_KEY_SECRET', SECRET);
    vi.stubEnv('RAZORPAY_WEBHOOK_SECRET', HOOK);
    resetConfig();
    service = new FakeRazorpay();
    overridePorts({
      notify: { send: async (mail) => void sent.push(mail as (typeof sent)[0]) },
      payments: new RazorpayPayments({
        keyId: 'rzp_test_abc',
        keySecret: SECRET,
        webhookSecret: HOOK,
        merchantName: 'Rolish',
        logger: getLogger(),
        fetch: service.fetch,
      }),
    });
  });

  const start = async (now = new Date()) => {
    const { passId, checkout } = await buy(MONTH, now);
    return { passId, order: checkout!.fields.order_id! };
  };
  async function returned(fields: Record<string, string>, passId: number) {
    const response = await comeBack(
      new Request('http://localhost/back', { method: 'POST', body: new URLSearchParams(fields) }),
      { params: Promise.resolve({ passId: String(passId) }) },
    );
    expect(response.status).toBe(303);
    const to = new URL(response.headers.get('location')!);
    return `${to.pathname}${to.search}`;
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
  const looks = async () =>
    (await getPool().query(`SELECT kind, payload FROM jobs WHERE status = 'queued'`)).rows;
  const status = async (passId: number) => (await loadPass(passId))!.status;

  it('starts one pass, whoever tells us and however often', async () => {
    const { passId, order } = await start();
    expect(await status(passId)).toBe('started');
    expect(await listPasses(me())).toEqual([]);
    const paid = service.pay(order);
    const back = service.signedReturn(paid, SECRET);
    expect(await returned(back, passId)).toBe(`/plans/passes/${passId}?payment=paid`);
    expect(await returned(back, passId)).toBe(`/plans/passes/${passId}?payment=paid`);
    expect(await noticed('order.paid', order)).toBe(200);
    expect(await noticed('order.paid', order)).toBe(200);
    // Two notices, one look; and it is about a pass, never about session 1000.
    expect(await looks()).toEqual([{ kind: 'plans.check_pass', payload: { passId } }]);
    const all = await Promise.all([checkPass(passId), checkPass(passId), checkPass(passId)]);
    expect(all).toEqual(['already', 'already', 'already']);
    expect(await books()).toEqual({ gateway: 999, unearned: -999, revenue: 0, due: 0 });
    expect(sent).toHaveLength(1);
  });

  it('starts one pass when all of them look at the same moment', async () => {
    const { passId, order } = await start();
    service.pay(order);
    const all = await Promise.all([checkPass(passId), checkPass(passId), checkPass(passId)]);
    expect(all.sort()).toEqual(['active', 'already', 'already']);
    expect((await books()).gateway).toBe(999);
    expect(sent).toHaveLength(1);
  });

  it('believes no browser and no forged notice', async () => {
    const { passId, order } = await start();
    const paid = service.pay(order);
    const failed = `/plans/passes/${passId}?payment=failed`;
    expect(await returned({ razorpay_payment_id: paid.id }, passId)).toBe(failed);
    expect(await returned(service.signedReturn(paid, 'guess'), passId)).toBe(failed);
    expect(await noticed('order.paid', order, 'guess')).toBe(400);
    expect(await looks()).toEqual([]);
    expect(await status(passId)).toBe('started');
    expect(await returned(service.signedReturn(paid, SECRET), 999_999)).toBe('/');
  });

  it('does not take the return of one pass for another', async () => {
    const one = await start();
    const other = await buy(QUARTER, new Date());
    const paid = service.pay(one.order);
    expect(await returned(service.signedReturn(paid, SECRET), other.passId)).toContain('failed');
    expect(await status(other.passId)).toBe('started');
  });

  it('believes no signature alone: a payment that failed starts nothing', async () => {
    const { passId, order } = await start();
    const back = service.signedReturn(service.pay(order, 'failed'), SECRET);
    expect(await returned(back, passId)).toContain('payment=checking');
    expect(await status(passId)).toBe('started');
  });

  it('starts nothing for another amount', async () => {
    const { passId, order } = await start();
    const paid = service.pay(order);
    paid.amount = 100;
    expect(await checkPass(passId)).toBe('none');
    expect(await status(passId)).toBe('started');
  });

  it('is the same order when they turn back and press again', async () => {
    const one = await start();
    const again = await start();
    expect(again).toEqual(one);
    service.pay(one.order);
    await checkPass(one.passId);
    // Paid: the next press is a new purchase.
    expect((await start()).passId).not.toBe(one.passId);
  });

  it('finds a payment nobody told us about', async () => {
    const { passId, order } = await start(NOW);
    await runPlansUpkeep({ now: days(0.01) });
    service.pay(order);
    await runPlansUpkeep({ now: days(1) });
    expect(await status(passId)).toBe('active');
  });

  it('gives back whole what arrives after the purchase was closed, once', async () => {
    const { passId, order } = await start(NOW);
    await runPlansUpkeep({ now: days(4.1) });
    expect(await status(passId)).toBe('closed');
    service.pay(order);
    expect(await checkPass(passId, { now: days(5) })).toBe('returned');
    expect(await status(passId)).toBe('returned');
    expect(await left(days(5))).toBe(5);
    expect(sent.at(-1)!.subject).toMatch(/came too late/);
    await runPlansUpkeep({ now: days(5) });
    await runPlansUpkeep({ now: days(5.1) });
    expect(service.refunds).toHaveLength(1);
    expect(await books()).toEqual({ gateway: 0, unearned: 0, revenue: 0, due: 0 });
  });

  it('gives back what arrives after the account closed or plans were switched off', async () => {
    const gone = await start(NOW);
    await getPool().query('UPDATE users SET deleted_at = now() WHERE id = $1', [asha]);
    service.pay(gone.order);
    expect(await checkPass(gone.passId, { now: NOW })).toBe('returned');
    await getPool().query('UPDATE users SET deleted_at = NULL WHERE id = $1', [asha]);
    const off = await start(NOW);
    openPlans(null);
    service.pay(off.order);
    expect(await checkPass(off.passId, { now: NOW })).toBe('returned');
  });

  it('puts a payment we were told of and never found on the list, until it is found', async () => {
    const { passId, order } = await start();
    const at = (minutes: number) => new Date(Date.now() + minutes * 60_000);
    // Signed, so it books a look; the records show nothing yet.
    expect(await noticed('order.paid', order)).toBe(200);
    await runPlansUpkeep({ now: at(5) });
    expect(await listPaymentProblems()).toEqual([]);
    await runPlansUpkeep({ now: at(20) });
    const [problem] = await listPaymentProblems();
    expect(problem).toMatchObject({ kind: 'paid_no_pass', reference: `pass:${passId}` });
    const retry = () =>
      retryProblem(problem!.id, { by: 'staff:1', fixers: { pass: fixPassPayment } });
    await expect(retry()).rejects.toThrow('the records still show no money');
    expect(await listPaymentProblems()).toHaveLength(1);

    service.pay(order);
    expect(await retry()).toContain('was found');
    expect(await status(passId)).toBe('active');
    expect(await listPaymentProblems()).toEqual([]);
    await expect(retry()).rejects.toThrow('settled already');
  });

  it('does not list a purchase that nobody said was paid', async () => {
    await start();
    await runPlansUpkeep({ now: new Date(Date.now() + 60 * 60_000) });
    expect(await listPaymentProblems()).toEqual([]);
  });

  it('lists a refund that does not go, and never sends one that went by hand', async () => {
    const { passId, order } = await start();
    service.pay(order);
    await checkPass(passId);
    await answerRefund(passId, 'whole', { expectPaise: 999_00 });
    service.balance = 0;
    await runPlansUpkeep();
    const [problem] = await listPaymentProblems();
    expect(problem).toMatchObject({ kind: 'refund_failed', reference: `pass:${passId}` });
    await expect(settleByHand(problem!.id, 'nothing_owed', { by: 'staff:1' })).rejects.toThrow(
      'still owed',
    );
    await settleByHand(problem!.id, 'sent_by_hand', { by: 'staff:1' });
    service.balance = 10_000_000;
    await runPlansUpkeep();
    expect(await listRefundsToSend('pass')).toEqual([]);
    expect(service.refunds).toHaveLength(0);
    expect(await listPaymentProblems()).toEqual([]);
    expect((await books()).due).toBe(0);
  });

  it('takes a refund off the list by itself once it goes', async () => {
    const { passId, order } = await start();
    service.pay(order);
    await checkPass(passId);
    await answerRefund(passId, 'whole', { expectPaise: 999_00 });
    service.balance = 0;
    await runPlansUpkeep();
    expect(await listPaymentProblems()).toHaveLength(1);
    service.balance = 10_000_000;
    await runPlansUpkeep();
    expect(await listPaymentProblems()).toEqual([]);
    expect(service.refunds).toHaveLength(1);
  });

  it('shows the purchase they left open, until it is paid or a day has gone', async () => {
    const { passId, order } = await start();
    expect((await getOpenPurchase(me()))?.id).toBe(passId);
    expect(await getOpenPurchase({ userId: asha + 1 })).toBeNull();
    expect(await getOpenPurchase(me(), { now: new Date(Date.now() + 25 * 3_600_000) })).toBeNull();
    service.pay(order);
    await checkPass(passId);
    expect(await getOpenPurchase(me())).toBeNull();
  });

  it('leaves refunds of passes and of sessions to their own modules', async () => {
    const { passId, order } = await start(NOW);
    service.pay(order);
    await checkPass(passId, { now: NOW });
    await answerRefund(passId, 'whole', { expectPaise: 999_00, now: NOW });
    expect(await listRefundsToSend('session')).toEqual([]);
    await runInsiderUpkeep({ now: NOW });
    expect(service.refunds).toHaveLength(0);
    await runPlansUpkeep({ now: NOW });
    expect(service.refunds).toHaveLength(1);
  });

  it('does not send a test refund with the real keys, nor count the pass then', async () => {
    const { passId, order } = await start(NOW);
    service.pay(order);
    await checkPass(passId, { now: NOW });
    await answerRefund(passId, 'whole', { expectPaise: 999_00, now: NOW });
    await getPool().query('UPDATE plan_passes SET is_live = true');
    await runPlansUpkeep({ now: NOW });
    expect(service.refunds).toHaveLength(0);
    expect((await books()).due).toBe(-999);
  });
});
