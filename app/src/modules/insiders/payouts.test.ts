import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import '@/worker/handlers';
import { closeDb, getPool } from '@/lib/db';
import { resetConfig } from '@/lib/config';
import { eraseSteps } from '@/modules/account-deletion/steps';
import { ledgerTotals } from '@/modules/ledger';
import { listPaymentProblems, retryProblem, settleByHand } from '@/modules/payment-problems';
import type { Payout, PayoutRequest, PayoutsPort } from '@/ports/payouts';
import { overridePorts, resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import {
  fixPayout,
  getEarnings,
  getSessionNote,
  getStatement,
  listOwed,
  markPayoutSentByHand,
  payInsiderNow,
  removePayoutDetails,
  savePayoutDetails,
  setMeetingLink,
  saveSessionNote,
  suspendInsider,
} from './index';
import { payoutsMode, recordPayoutAnswer, shownOf } from './payouts';
import { lastPayday, nextPayday } from './schedule';
import { book, hours, makeInsiderWorld, NOW, rejection, SLOT, type InsiderWorld } from './testing';
import { runInsiderUpkeep } from './upkeep';

const UPI = { kind: 'upi', name: 'Ira W', address: 'Ira.Work@okbank' };
const ACCOUNT = '123456789012';
const BANK = {
  kind: 'bank',
  name: 'Ira W',
  account: '1234 5678 9012',
  accountAgain: ACCOUNT,
  ifsc: 'abcd0123456',
};
/** The session of Tuesday 29 December is settled by itself on Wednesday evening. */
const SETTLED = hours(25, SLOT);
/** Monday 4 January, ten in the morning in India. */
const PAYDAY = new Date('2027-01-04T04:30:00Z');

let w: InsiderWorld;
beforeEach(async () => {
  await resetDatabase();
  w = await makeInsiderWorld();
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

async function meet(candidate: number, startsAt: Date, now: Date) {
  const id = await book(w, candidate, { startsAt, now });
  await setMeetingLink(w.ira, id, 'https://meet.example/a', { now });
  await runInsiderUpkeep({ now: hours(25, startsAt) });
  return id;
}
/** A session that took place, worth Rs 420 to the insider. */
async function earn() {
  return meet(w.asha, SLOT, NOW);
}
const payouts = async () =>
  (
    await getPool().query<{ id: number; status: string; amount: number; sealed: string | null }>(
      'SELECT id, status, amount_paise AS amount, sealed FROM insider_payouts ORDER BY id',
    )
  ).rows;
const balance = async (now: Date) => (await getEarnings(w.ira, { now })).balancePaise;

/** A service that answers as told. */
class Bank implements PayoutsPort {
  isReal = false;
  answer: Payout['status'] | 'unreachable' = 'on_its_way';
  readonly sent: PayoutRequest[] = [];
  async send(request: PayoutRequest) {
    if (this.answer === 'unreachable') throw new Error(`no answer for ${ACCOUNT}`);
    this.sent.push(request);
    return { payoutId: 'p1', status: this.answer };
  }
  async find() {
    return null;
  }
}

describe('payout days', () => {
  it('are Mondays from ten in India', () => {
    expect(lastPayday(PAYDAY)).toEqual(PAYDAY);
    expect(lastPayday(new Date(PAYDAY.getTime() - 1))).toEqual(hours(-168, PAYDAY));
    expect(nextPayday(SETTLED)).toEqual(PAYDAY);
    expect(nextPayday(PAYDAY)).toEqual(hours(168, PAYDAY));
  });
});

describe('payout details', () => {
  it('are kept sealed, and only the last characters can be read', async () => {
    await savePayoutDetails(w.ira, BANK, { now: NOW });
    const { rows } = await getPool().query('SELECT * FROM insider_payout_details');
    expect(JSON.stringify(rows)).not.toContain(ACCOUNT);
    expect(rows[0]).toMatchObject({ kind: 'bank', shown: '••••9012' });
    expect(JSON.stringify(await getEarnings(w.ira, { now: NOW }))).not.toContain(ACCOUNT);
    expect(w.notices.at(-1)?.subject).toBe('Your payout details were changed');
    expect(JSON.stringify(w.notices)).not.toContain('9012');
    const { rows: logs } = await getPool().query('SELECT detail FROM audit_logs');
    expect(JSON.stringify(logs)).not.toContain('9012');
  });

  it('show little of a UPI address, and nothing of a short one', () => {
    expect(shownOf({ kind: 'upi', name: 'x', address: '9876543210@okbank' })).toBe('••••10@okbank');
    expect(shownOf({ kind: 'upi', name: 'x', address: 'ira@okbank' })).toBe('••••@okbank');
  });

  it.each([
    [{ ...BANK, accountAgain: '123456789013' }, 'not the same'],
    [{ ...BANK, account: '12', accountAgain: '12' }, '9 to 18 digits'],
    [{ ...BANK, ifsc: 'ABCD1123456' }, 'IFSC'],
    [{ ...UPI, address: 'ira@' }, 'UPI ID'],
    [{ ...UPI, name: '' }, 'name on the account'],
    [{ kind: 'cash' }, 'Choose UPI'],
  ])('are refused when they cannot be right', async (input, words) => {
    expect((await rejection(savePayoutDetails(w.ira, input))).message).toContain(words);
  });
});

describe('a payout', () => {
  it('goes out on Monday, once, and the books stay even', async () => {
    await savePayoutDetails(w.ira, UPI, { now: NOW });
    await earn();
    expect(await balance(SETTLED)).toBe(42_000);
    await runInsiderUpkeep({ now: hours(-1, PAYDAY) });
    expect(await payouts()).toEqual([]);
    expect((await runInsiderUpkeep({ now: PAYDAY })).payoutsSent).toBe(1);
    await runInsiderUpkeep({ now: hours(1, PAYDAY) });
    expect(await payouts()).toMatchObject([{ status: 'sent', amount: 42_000, sealed: null }]);
    expect(await balance(PAYDAY)).toBe(0);
    expect(await ledgerTotals()).toEqual({ sumPaise: 0, unbalanced: 0 });
    expect(w.notices.at(-1)?.subject).toBe('A test payout of ₹420 was made');
  });

  it('leaves what was earned since Monday for the next one', async () => {
    await savePayoutDetails(w.ira, UPI, { now: NOW });
    await earn();
    await runInsiderUpkeep({ now: PAYDAY });
    const next = hours(24 * 7, SLOT);
    await meet(w.ben, next, PAYDAY);
    expect(await payouts()).toHaveLength(1);
    await runInsiderUpkeep({ now: hours(168, PAYDAY) });
    expect(await payouts()).toHaveLength(2);
  });

  it('waits for details, asks for them once, and for a day after they change', async () => {
    await earn();
    await runInsiderUpkeep({ now: PAYDAY });
    await runInsiderUpkeep({ now: hours(1, PAYDAY) });
    const asked = w.notices.filter((one) => one.subject.startsWith('Tell us where'));
    expect(asked).toHaveLength(1);
    await savePayoutDetails(w.ira, UPI, { now: hours(2, PAYDAY) });
    await runInsiderUpkeep({ now: hours(25, PAYDAY) });
    expect((await getEarnings(w.ira, { now: hours(25, PAYDAY) })).block).toBe('new_details');
    expect(await payouts()).toEqual([]);
    await runInsiderUpkeep({ now: hours(26, PAYDAY) });
    expect(await payouts()).toMatchObject([{ status: 'sent' }]);
  });

  it('that a bank refuses is owed again, and waits for new details', async () => {
    await savePayoutDetails(w.ira, { ...UPI, address: 'refused.one@okbank' }, { now: NOW });
    await earn();
    await runInsiderUpkeep({ now: PAYDAY });
    await runInsiderUpkeep({ now: hours(1, PAYDAY) });
    expect(await payouts()).toMatchObject([{ status: 'failed', sealed: null }]);
    expect(await balance(PAYDAY)).toBe(42_000);
    expect(await listPaymentProblems()).toMatchObject([{ kind: 'payout_failed' }]);
    expect(w.notices.at(-1)?.subject).toBe('Your payout did not arrive');
    await savePayoutDetails(w.ira, UPI, { now: hours(2, PAYDAY) });
    await runInsiderUpkeep({ now: hours(27, PAYDAY) });
    expect(await payouts()).toMatchObject([{ status: 'failed' }, { status: 'sent' }]);
    expect(await listPaymentProblems()).toEqual([]);
    expect(await ledgerTotals()).toEqual({ sumPaise: 0, unbalanced: 0 });
  });

  it('keeps its reference when the service cannot be reached, and logs no account', async () => {
    const bank = new Bank();
    bank.answer = 'unreachable';
    overridePorts({ payouts: bank });
    await savePayoutDetails(w.ira, BANK, { now: NOW });
    const session = await earn();
    await runInsiderUpkeep({ now: PAYDAY });
    const [problem] = await listPaymentProblems();
    expect(JSON.stringify(problem)).not.toContain(ACCOUNT);
    expect(await balance(PAYDAY)).toBe(0);
    bank.answer = 'arrived';
    await retryProblem(problem!.id, { by: 'staff:1', fixers: { payout: fixPayout }, now: PAYDAY });
    expect(bank.sent).toMatchObject([
      { reference: problem!.reference, amountMinor: 42_000, destination: { account: ACCOUNT } },
    ]);
    expect(await payouts()).toMatchObject([{ status: 'sent' }]);
    expect(session).toBeGreaterThan(0);
  });

  it('that comes back days later is owed again', async () => {
    await savePayoutDetails(w.ira, UPI, { now: NOW });
    await earn();
    await runInsiderUpkeep({ now: PAYDAY });
    const [paid] = await payouts();
    const failed = { payoutId: 'p1', status: 'failed' as const };
    await recordPayoutAnswer(paid!.id, failed, hours(48, PAYDAY));
    await recordPayoutAnswer(paid!.id, failed, hours(49, PAYDAY));
    expect(await balance(hours(50, PAYDAY))).toBe(42_000);
    expect(await ledgerTotals()).toEqual({ sumPaise: 0, unbalanced: 0 });
  });

  it('sent by hand is written down and never goes twice', async () => {
    await savePayoutDetails(w.ira, { ...UPI, address: 'refused.one@okbank' }, { now: NOW });
    await earn();
    await runInsiderUpkeep({ now: PAYDAY });
    const [problem] = await listPaymentProblems();
    await settleByHand(problem!.id, 'sent_by_hand', {
      by: 'staff:1',
      markPayout: markPayoutSentByHand,
      now: PAYDAY,
    });
    expect(await payouts()).toMatchObject([{ status: 'sent_by_hand' }]);
    expect(await balance(PAYDAY)).toBe(0);
    expect(await ledgerTotals()).toEqual({ sumPaise: 0, unbalanced: 0 });
  });

  it('to a suspended insider waits for a person', async () => {
    await savePayoutDetails(w.ira, UPI, { now: NOW });
    await earn();
    await suspendInsider(w.insiderId, { by: 'staff:1', reason: 'being looked at', now: SETTLED });
    await runInsiderUpkeep({ now: PAYDAY });
    expect(await listOwed({ now: PAYDAY })).toMatchObject([
      { userId: w.ira, block: 'suspended', owedPaise: 42_000 },
    ]);
    expect(await payInsiderNow(w.ira, { by: 'staff:1', now: PAYDAY })).toBe('It was sent.');
    expect((await rejection(payInsiderNow(w.ira, { by: 'staff:1', now: PAYDAY }))).message).toBe(
      'Nothing is owed to this insider.',
    );
  });

  it('goes before the details are erased with the account', async () => {
    await savePayoutDetails(w.ira, UPI, { now: NOW });
    await earn();
    await getPool().query('UPDATE users SET deleted_at = $2 WHERE id = $1', [
      w.ira,
      hours(1, SETTLED),
    ]);
    const erase = eraseSteps().find(([name]) => name === 'insiders')![1];
    const closedAt = hours(1, SETTLED);
    await erase({ userId: w.ira, kind: 'candidate', email: null, closedAt, now: closedAt });
    expect(await payouts()).toMatchObject([{ status: 'sent', sealed: null }]);
    const { rows } = await getPool().query('SELECT 1 FROM insider_payout_details');
    expect(rows).toEqual([]);
  });

  it('never goes through a real service without its own yes', async () => {
    const bank = new Bank();
    bank.isReal = true;
    overridePorts({ payouts: bank });
    process.env.PAYOUTS_LIVE = 'yes';
    resetConfig();
    try {
      await savePayoutDetails(w.ira, UPI, { now: NOW });
      await earn();
      // Even with the yes: these sessions were paid with test money.
      expect(payoutsMode()).toBe('off');
      await runInsiderUpkeep({ now: PAYDAY });
      expect(bank.sent).toEqual([]);
      expect((await rejection(payInsiderNow(w.ira, { by: 'staff:1' }))).message).toContain('off');
    } finally {
      delete process.env.PAYOUTS_LIVE;
      resetConfig();
    }
  });
});

describe('the statement', () => {
  it('adds up: what was paid, what Rolish kept, what was sent and what is left', async () => {
    await savePayoutDetails(w.ira, UPI, { now: NOW });
    await earn();
    await runInsiderUpkeep({ now: PAYDAY });
    const at = { now: hours(1, PAYDAY) };
    expect((await getEarnings(w.ira, at)).months).toEqual(['2027-01', '2026-12']);
    expect(await getStatement(w.ira, '2026-12', at)).toMatchObject({
      openedPaise: 0,
      paidPaise: 60_000,
      rolishPaise: 18_000,
      earnedPaise: 42_000,
      sentPaise: 0,
      closedPaise: 42_000,
    });
    expect(await getStatement(w.ira, '2027-01', at)).toMatchObject({
      openedPaise: 42_000,
      earnedPaise: 0,
      sentPaise: 42_000,
      closedPaise: 0,
      lines: [{ kind: 'payout', amountPaise: -42_000 }],
    });
    expect(await getStatement(w.ira, '2026-11', at)).toBeNull();
    expect(await getStatement(w.ira, '2026-13', at)).toBeNull();
    expect(await getStatement(w.asha, '2026-12', at)).toBeNull();
  });
});

describe('notes about a session', () => {
  it('are read by the one who wrote them and nobody else', async () => {
    const id = await book(w, w.asha);
    await saveSessionNote(w.asha, id, 'Ask about on-call.');
    expect(await getSessionNote(w.asha, id)).toBe('Ask about on-call.');
    expect(await getSessionNote(w.ira, id)).toBe('');
    expect((await rejection(saveSessionNote(w.ben, id, 'x'))).code).toBe('not_found');
    await saveSessionNote(w.asha, id, ' ');
    expect(await getSessionNote(w.asha, id)).toBe('');
  });

  it('and details go when the person takes them away', async () => {
    await savePayoutDetails(w.ira, UPI, { now: NOW });
    await removePayoutDetails(w.ira);
    expect((await getEarnings(w.ira, { now: NOW })).details).toBeNull();
  });
});
