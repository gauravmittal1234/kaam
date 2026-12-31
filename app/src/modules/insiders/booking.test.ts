import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { accountBalance, ledgerTotals } from '@/modules/ledger';
import { DevPayments } from '@/adapters/payments/dev-payments';
import { resetConfig } from '@/lib/config';
import type { PaymentsPort } from '@/ports/payments';
import { overridePorts, resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { captureNotices } from '@/test/hiring';
import { paymentsWith } from '@/test/payments';
import { createTestUser } from '@/test/users';
import { bookingModeOf, holdSlot, isBookingOn, payForSession, releaseHold } from './booking';
import {
  addInsider,
  book,
  hours,
  makeInsiderWorld,
  minutes,
  NOW,
  rejection,
  sessionRow,
  SLOT,
  type InsiderWorld,
} from './testing';
import { runInsiderUpkeep } from './upkeep';

let w: InsiderWorld;
beforeEach(async () => {
  await resetDatabase();
  w = await makeInsiderWorld();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetConfig();
  resetPorts();
});
afterAll(() => closeDb());

const hold = (userId: number, over: object = {}, now = NOW) =>
  holdSlot(
    userId,
    { insiderId: w.insiderId, minutes: 20, startsAt: SLOT.toISOString(), note: '', ...over },
    { now },
  );
const pay = (userId: number, id: number, now = NOW) =>
  payForSession(userId, id, { agreed: true }, { now });
const usePayments = (port: PaymentsPort) => {
  captureNotices();
  overridePorts({ payments: port, notify: { send: async () => undefined } });
};
async function taken(): Promise<number> {
  const { rows } = await getPool().query<{ total: number }>(
    `SELECT coalesce(sum(CASE kind WHEN 'charge' THEN amount_paise ELSE -amount_paise END), 0)::int
       AS total FROM dev_payments`,
  );
  return rows[0]!.total;
}

describe('booking a session', () => {
  it('holds the slot, takes the payment, confirms, and tells both people without naming anyone', async () => {
    const { sessionId, holdExpiresAt } = await hold(w.asha);
    expect(holdExpiresAt).toEqual(minutes(10));
    await pay(w.asha, sessionId);
    expect(await sessionRow(sessionId)).toMatchObject({
      status: 'confirmed',
      price_paise: 60_000,
      payout_paise: 42_000,
    });
    expect(await accountBalance('gateway')).toBe(60_000);
    expect(await accountBalance('unearned')).toBe(-60_000);
    expect(w.notices).toHaveLength(2);
    for (const notice of w.notices) {
      expect(`${notice.subject} ${notice.body}`).not.toMatch(/Ira|Asha|Tidewater|Surname/);
      expect(notice.body).toContain('Tue 29 Dec, 6:00 pm');
    }
  });

  it('needs the candidate to agree that it is not a referral', async () => {
    const { sessionId } = await hold(w.asha);
    const refused = await rejection(
      payForSession(w.asha, sessionId, { agreed: false }, { now: NOW }),
    );
    expect(refused.code).toBe('validation');
    expect(await taken()).toBe(0);
  });

  it.each([
    ['a time the insider is not free', { startsAt: '2026-12-29T03:30:00.000Z' }],
    ['a time off the half hour', { startsAt: '2026-12-29T12:40:00.000Z' }],
    ['a time less than a day away', { startsAt: '2026-12-27T12:30:00.000Z' }],
    ['a time too far ahead', { startsAt: '2027-03-29T12:30:00.000Z' }],
  ])('refuses %s', async (_name, over) => {
    expect((await rejection(hold(w.asha, over))).code).toBe('conflict');
  });

  it.each([
    ['a length that is not sold', { minutes: 30 }],
    ['a time that is no time', { startsAt: 'tomorrow' }],
  ])('refuses %s', async (_name, over) => {
    expect((await rejection(hold(w.asha, over))).code).toBe('validation');
  });

  it('is between the right people only', async () => {
    const { sessionId } = await hold(w.asha);
    expect((await rejection(pay(w.ben, sessionId))).code).toBe('not_found');
    expect((await rejection(pay(w.ira, sessionId))).code).toBe('not_found');
    expect((await rejection(releaseHold(w.ben, sessionId, { now: NOW }))).code).toBe('not_found');
    expect((await sessionRow(sessionId)).status).toBe('held');
  });
});

describe('no double booking', () => {
  it('gives one slot to one of twelve people who ask at the same moment', async () => {
    const people = await Promise.all(
      Array.from({ length: 12 }, (_, index) => createTestUser(`crowd${index}`)),
    );
    const results = await Promise.allSettled(people.map((id) => hold(id)));
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    for (const result of results) {
      if (result.status === 'rejected') expect(result.reason).toMatchObject({ code: 'conflict' });
    }
  });

  it('is refused by the database itself, for the insider and for the candidate', async () => {
    const id = await book(w, w.asha);
    const other = await addInsider('omar', 'omar@tidewater.example', {
      profile: { firstName: 'Omar' },
    });
    const copy = (insiderProfile: number, insider: number, candidate: number, shift: string) =>
      getPool().query(
        `INSERT INTO insider_sessions (insider_profile_id, insider_user_id, candidate_user_id,
           company_id, minutes, starts_at, ends_at, price_paise, payout_paise, hold_expires_at)
         SELECT $2, $3, $4, company_id, minutes, starts_at + $5::interval, ends_at + $5::interval,
           price_paise, payout_paise, hold_expires_at FROM insider_sessions WHERE id = $1`,
        [id, insiderProfile, insider, candidate, shift],
      );
    await expect(copy(w.insiderId, w.ira, w.ben, '19 minutes')).rejects.toThrow(/insider_free/);
    await expect(copy(other.insiderId, other.userId, w.asha, '-19 minutes')).rejects.toThrow(
      /candidate_free/,
    );
    // Touching is not overlapping.
    await copy(w.insiderId, w.ira, w.ben, '20 minutes');
  });

  it('does not let one person be in two sessions at once, on either side', async () => {
    const omar = await addInsider('omar', 'omar@tidewater.example');
    w.notices = captureNotices();
    await book(w, w.asha);
    const again = holdSlot(
      w.asha,
      { insiderId: omar.insiderId, minutes: 20, startsAt: SLOT.toISOString(), note: '' },
      { now: NOW },
    );
    expect((await rejection(again)).message).toMatch(/you already have/i);
  });

  it('gives an abandoned slot to the next person once ten minutes are over, not before', async () => {
    const { sessionId } = await hold(w.asha);
    expect((await rejection(hold(w.ben, {}, minutes(9.9)))).code).toBe('conflict');
    await hold(w.ben, {}, minutes(10));
    expect((await sessionRow(sessionId)).status).toBe('expired');
    expect((await rejection(pay(w.asha, sessionId, minutes(10)))).message).toMatch(/ran out/i);
    expect(await taken()).toBe(0);
  });

  it('keeps one unpaid hold per candidate, and lets them give it up', async () => {
    const one = await hold(w.asha);
    const two = await hold(w.asha, { startsAt: '2026-12-29T13:30:00.000Z' });
    expect((await sessionRow(one.sessionId)).status).toBe('expired');
    await releaseHold(w.asha, two.sessionId, { now: NOW });
    expect((await sessionRow(two.sessionId)).status).toBe('expired');
  });

  it('stops someone who only holds slots', async () => {
    for (let n = 0; n < 20; n += 1) await hold(w.asha);
    expect((await rejection(hold(w.asha))).code).toBe('rate_limited');
    // A day later it is over.
    await hold(w.asha, { startsAt: '2027-01-02T12:30:00.000Z' }, hours(24.1));
  });
});

describe('payments that go wrong', () => {
  it('charge once however often the button is pressed', async () => {
    const { sessionId } = await hold(w.asha);
    await Promise.all([pay(w.asha, sessionId), pay(w.asha, sessionId), pay(w.asha, sessionId)]);
    await pay(w.asha, sessionId);
    expect(await taken()).toBe(60_000);
    expect(await accountBalance('gateway')).toBe(60_000);
    expect(w.notices).toHaveLength(2);
  });

  it('refused: nothing is booked and the hold stays for another try', async () => {
    usePayments(paymentsWith({ charge: async () => ({ chargeId: 'x', status: 'failed' }) }));
    const { sessionId } = await hold(w.asha);
    expect((await rejection(pay(w.asha, sessionId))).message).toMatch(/did not go through/i);
    expect((await sessionRow(sessionId)).status).toBe('held');
    usePayments(paymentsWith({}));
    await pay(w.asha, sessionId);
    expect((await sessionRow(sessionId)).status).toBe('confirmed');
  });

  it('answer lost after the money was taken: the worker finds it and confirms', async () => {
    const real = new DevPayments();
    usePayments(
      paymentsWith({
        charge: async (request) => {
          await real.charge(request);
          throw new Error('connection lost');
        },
      }),
    );
    const { sessionId } = await hold(w.asha);
    expect((await rejection(pay(w.asha, sessionId))).message).toMatch(/checking/i);
    // Until that is known, the slot is not given away.
    expect((await rejection(hold(w.ben, {}, minutes(11)))).code).toBe('conflict');
    await runInsiderUpkeep({ now: minutes(11) });
    expect((await sessionRow(sessionId)).status).toBe('confirmed');
    expect(await accountBalance('gateway')).toBe(60_000);
  });

  it('never charged: the worker ends the hold', async () => {
    usePayments(
      paymentsWith({
        charge: async () => {
          throw new Error('no connection');
        },
      }),
    );
    const { sessionId } = await hold(w.asha);
    await rejection(pay(w.asha, sessionId));
    await runInsiderUpkeep({ now: minutes(11) });
    expect((await sessionRow(sessionId)).status).toBe('expired');
    expect((await ledgerTotals()).sumPaise).toBe(0);
  });

  it('arrives after the hold ended: it is given back in full', async () => {
    const real = new DevPayments();
    const { sessionId } = await hold(w.asha);
    usePayments(
      paymentsWith({
        charge: async (request) => {
          // The hold is ended while the payment page is open.
          await getPool().query(`UPDATE insider_sessions SET status = 'expired' WHERE id = $1`, [
            sessionId,
          ]);
          return real.charge(request);
        },
      }),
    );
    expect((await rejection(pay(w.asha, sessionId))).message).toMatch(/refund/i);
    await runInsiderUpkeep({ now: minutes(12) });
    expect(await taken()).toBe(0);
    expect(await accountBalance('gateway')).toBe(0);
    expect(await accountBalance('refunds_due')).toBe(0);
    // Nothing took place, so nobody is owed anything for it.
    expect(await accountBalance('insider_payable')).toBe(0);
    expect(await accountBalance('insider_cost')).toBe(0);
  });
});

it('nothing can be booked while payments are off, and the reason is said', async () => {
  // A hold made before they went off cannot be paid either.
  const { sessionId } = await hold(w.asha);
  vi.stubEnv('PAYMENTS_ADAPTER', 'off');
  resetConfig();
  expect(isBookingOn()).toBe(false);
  expect((await rejection(hold(w.ben))).message).toMatch(/cannot take payments/i);
  expect((await rejection(pay(w.asha, sessionId))).message).toMatch(/cannot take payments/i);
  expect((await sessionRow(sessionId)).status).toBe('held');
});

it('is open on the live site only with real money, and elsewhere to be tried', () => {
  for (const mode of ['off', 'stand_in', 'test'] as const) {
    expect(bookingModeOf(mode, true)).toBe('off');
    expect(bookingModeOf(mode, false)).toBe(mode);
  }
  expect(bookingModeOf('live', true)).toBe('live');
});
