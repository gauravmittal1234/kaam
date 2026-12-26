import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DevPayments } from '@/adapters/payments/dev-payments';
import { resetConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import { accountBalance } from '@/modules/ledger';
import { overridePorts, resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { giveFeedback, reportProblem } from './after';
import { holdSlot, payForSession } from './booking';
import { stopBeingInsider } from './profile';
import * as queries from './queries';
import {
  askToMove,
  cancelSession,
  getSession,
  moveSession,
  objectToAbsence,
  sayAbsent,
  setMeetingLink,
} from './sessions';
import {
  listInsiderReports,
  listWaitingSessions,
  releaseHoldByStaff,
  resolveInsiderReport,
  settleSessionByStaff,
  suspendInsider,
} from './staff';
import {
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

/**
 * Money is held, not settled against either person, while the facts are disputed or an
 * answer never came. And nobody gets less than they were shown.
 */

const LINK = 'https://meet.example/abc-defg';
const GOOD = { rating: 5, referralAnswer: 'not_mentioned', comment: '' };
let w: InsiderWorld;
let id: number;
beforeEach(async () => {
  await resetDatabase();
  w = await makeInsiderWorld();
  id = await book(w, w.asha);
  w.notices.length = 0;
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  resetConfig();
  resetPorts();
});
afterAll(() => closeDb());

const before = (n: number) => minutes(-n, SLOT);
const END = minutes(20, SLOT);
const LATER = hours(72, END);
const addLink = () => setMeetingLink(w.ira, id, LINK, { now: NOW });
const status = async () => (await sessionRow(id)).status;
const money = async () => ({
  held: await accountBalance('gateway'),
  payout: -(await accountBalance('insider_payable', w.ira)) || 0,
});
/** Taken, and given to nobody yet. */
const HELD = { held: 60_000, payout: 0 };
const REFUNDED = { held: 0, payout: 0 };
const PAID = { held: 60_000, payout: 42_000 };
const waiting = async (now = LATER) =>
  (await listWaitingSessions({ now })).map((row) => [row.sessionId, row.reason]);

describe('an insider who asked to move, and got no answer', () => {
  beforeEach(async () => {
    await addLink();
    await askToMove(w.ira, id, { now: before(120) });
  });

  it('is not paid by the clock: a person decides', async () => {
    await runInsiderUpkeep({ now: LATER });
    expect(await status()).toBe('confirmed');
    expect(await money()).toEqual(HELD);
    expect(await waiting()).toEqual([[id, 'move_unanswered']]);
    // The candidate has a day to say what happened before anyone at Rolish has to.
    expect(await waiting(hours(23, END))).toEqual([]);
    const seen = await getSession(w.asha, id, { now: LATER });
    expect(seen?.waitsFor).toBe('move_unanswered');
    await settleSessionByStaff(id, 'insider_no_show', { by: 'Sana', now: LATER });
    await runInsiderUpkeep({ now: LATER });
    expect(await money()).toEqual(REFUNDED);
    expect(await waiting()).toEqual([]);
  });

  it('leaves the candidate the full refund they were promised, after the start too', async () => {
    const seen = await getSession(w.asha, id, { now: LATER });
    expect(seen).toMatchObject({ canCancel: true, refundIfCancelledPaise: 60_000 });
    expect((await getSession(w.ira, id, { now: LATER }))?.canCancel).toBe(false);
    expect((await rejection(cancelSession(w.ira, id, { now: LATER }))).code).toBe('conflict');
    await cancelSession(w.asha, id, { now: LATER });
    await runInsiderUpkeep({ now: LATER });
    expect(await money()).toEqual(REFUNDED);
  });

  it('cannot be cancelled once the candidate has said it took place, or while a person looks', async () => {
    const { reportId } = await reportProblem(
      w.ira,
      { sessionId: id, category: 'conduct', details: '' },
      { now: END },
    );
    expect((await getSession(w.asha, id, { now: END }))?.canCancel).toBe(false);
    expect((await rejection(cancelSession(w.asha, id, { now: END }))).code).toBe('conflict');
    await giveFeedback(w.asha, id, GOOD, { now: END });
    await resolveInsiderReport(reportId, { by: 'Sana', resolution: 'no_action', now: END });
    expect((await rejection(cancelSession(w.asha, id, { now: END }))).code).toBe('conflict');
    await runInsiderUpkeep({ now: LATER });
    expect(await money()).toEqual(PAID);
  });

  it('is paid at once when the candidate says it took place anyway', async () => {
    await giveFeedback(w.asha, id, GOOD, { now: END });
    expect(await money()).toEqual(PAID);
  });

  it('cannot turn it against the candidate by saying they did not come', async () => {
    await sayAbsent(w.ira, id, { now: END });
    expect(w.notices.at(-1)?.body).not.toMatch(/settled as they said/);
    expect(w.notices.at(-1)?.body).toMatch(/person at Rolish/);
    await runInsiderUpkeep({ now: LATER });
    expect(await money()).toEqual(HELD);
    expect(await waiting()).toEqual([[id, 'move_unanswered']]);
  });

  it('refunds the candidate who says the insider did not come', async () => {
    await sayAbsent(w.asha, id, { now: END });
    await runInsiderUpkeep({ now: LATER });
    expect(await status()).toBe('insider_no_show');
  });

  it('is named in the reminders to both', async () => {
    w.notices.length = 0;
    await runInsiderUpkeep({ now: before(60) });
    expect(w.notices).toHaveLength(2);
    for (const notice of w.notices) expect(notice.body).toMatch(/asked for another time/);
    expect(w.notices.some((notice) => /full refund/.test(notice.body))).toBe(true);
  });
});

describe('a session with no meeting link', () => {
  it('is held for a person, whether the insider says nothing or blames the candidate', async () => {
    await runInsiderUpkeep({ now: LATER });
    expect(await money()).toEqual(HELD);
    expect(await waiting()).toEqual([[id, 'no_link']]);
    await sayAbsent(w.ira, id, { now: LATER });
    await runInsiderUpkeep({ now: hours(48, LATER) });
    expect(await money()).toEqual(HELD);
    expect((await getSession(w.ira, id, { now: LATER }))?.waitsFor).toBe('no_link');
  });

  it('is not announced to the candidate as if a link will be there', async () => {
    await runInsiderUpkeep({ now: before(60) });
    const mail = w.notices.find((notice) => notice.to.startsWith('asha'));
    expect(mail?.body).toMatch(/no meeting link yet/i);
  });

  it('settles as ever once the candidate speaks', async () => {
    await giveFeedback(w.asha, id, GOOD, { now: END });
    expect(await money()).toEqual(PAID);
  });
});

it('sessions that wait for a person do not keep others from being settled', async () => {
  const other = await book(w, w.ben, { startsAt: new Date('2026-12-30T12:30:00Z') });
  await setMeetingLink(w.ira, other, LINK, { now: NOW });
  expect(await queries.loadIdsToSettle(LATER, 1)).toEqual([other]);
});

describe('"I was there"', () => {
  const at = { now: hours(1, END) };
  beforeEach(addLink);

  it('is remembered on the session, so a closed report cannot settle it against them', async () => {
    await sayAbsent(w.ira, id, { now: END });
    await objectToAbsence(w.asha, id, at);
    const [report] = await listInsiderReports();
    expect(report).toMatchObject({ category: 'absence', candidateObjected: true });
    const refused = await rejection(
      resolveInsiderReport(report!.id, { by: 'Sana', resolution: 'action_taken', now: LATER }),
    );
    expect(refused).toMatchObject({ code: 'conflict' });
    expect(refused.message).toMatch(/settle the session first/i);
    await runInsiderUpkeep({ now: LATER });
    expect(await money()).toEqual(HELD);
    expect(await waiting(hours(2, END))).toEqual([[id, 'disputed']]);
    await settleSessionByStaff(id, 'completed', { by: 'Sana', now: LATER });
    await resolveInsiderReport(report!.id, { by: 'Sana', resolution: 'no_action', now: LATER });
    expect(await listInsiderReports()).toEqual([]);
  });

  it('can be said while another report is open, and outlives it', async () => {
    await sayAbsent(w.ira, id, { now: END });
    const { reportId } = await reportProblem(
      w.ira,
      { sessionId: id, category: 'conduct', details: '' },
      { now: END },
    );
    expect(await getSession(w.asha, id, at)).toMatchObject({ canObject: true });
    await objectToAbsence(w.asha, id, at);
    expect(await getSession(w.asha, id, at)).toMatchObject({ canObject: false, youObjected: true });
    // The unrelated report is not a way round the dispute.
    await rejection(
      resolveInsiderReport(reportId, { by: 'Sana', resolution: 'no_action', now: LATER }),
    );
    await getPool().query(
      `UPDATE insider_reports SET resolved_at = now(), resolution = 'no_action', resolved_by = 'x'`,
    );
    await runInsiderUpkeep({ now: LATER });
    expect(await money()).toEqual(HELD);
  });

  it('works the same for the insider', async () => {
    await sayAbsent(w.asha, id, { now: END });
    await objectToAbsence(w.ira, id, at);
    await objectToAbsence(w.ira, id, at);
    expect(await listInsiderReports()).toHaveLength(1);
    await runInsiderUpkeep({ now: LATER });
    expect(await money()).toEqual(HELD);
  });

  it('is the same as feedback that it took place', async () => {
    await sayAbsent(w.ira, id, { now: END });
    await giveFeedback(w.asha, id, GOOD, at);
    expect((await getSession(w.asha, id, at))?.isUnderReview).toBe(true);
    await runInsiderUpkeep({ now: LATER });
    expect(await money()).toEqual(HELD);
    expect(await waiting()).toEqual([[id, 'disputed']]);
  });

  it('is only for someone the other person said it of, in their own session', async () => {
    expect((await rejection(objectToAbsence(w.asha, id, at))).code).toBe('conflict');
    await sayAbsent(w.ira, id, { now: END });
    expect((await rejection(objectToAbsence(w.ira, id, at))).code).toBe('conflict');
    expect((await rejection(objectToAbsence(w.ben, id, at))).code).toBe('not_found');
  });

  it('a report that they disagree about who came is not closed before the session is settled', async () => {
    const { reportId } = await reportProblem(
      w.asha,
      { sessionId: id, category: 'absence', details: '' },
      { now: END },
    );
    const refused = await rejection(
      resolveInsiderReport(reportId, { by: 'Sana', resolution: 'no_action', now: LATER }),
    );
    expect(refused.code).toBe('conflict');
  });
});

describe('the refund shown before cancelling', () => {
  it('is never quietly made smaller', async () => {
    const shown = (await getSession(w.asha, id, { now: before(24 * 60 + 5) }))!;
    expect(shown.refundIfCancelledPaise).toBe(60_000);
    const late = { now: before(24 * 60 - 1) };
    const refused = await rejection(
      cancelSession(w.asha, id, { ...late, shownRefundPaise: shown.refundIfCancelledPaise }),
    );
    expect(refused.code).toBe('conflict');
    expect(refused.message).toMatch(/Nothing was cancelled.*₹300/);
    expect(await status()).toBe('confirmed');
    await cancelSession(w.asha, id, { ...late, shownRefundPaise: 30_000 });
    expect(await status()).toBe('cancelled');
  });

  it('may turn out larger, and has to be known', async () => {
    const at = { now: before(60) };
    expect(
      (await rejection(cancelSession(w.asha, id, { ...at, shownRefundPaise: null }))).code,
    ).toBe('conflict');
    await askToMove(w.ira, id, at);
    const { refundPaise } = await cancelSession(w.asha, id, { ...at, shownRefundPaise: 30_000 });
    expect(refundPaise).toBe(60_000);
  });
});

it('a time offered for a move can be taken when the hold on it ran out', async () => {
  const time = new Date('2026-12-30T12:30:00Z').toISOString();
  const hold = (who: number, startsAt: string, now: Date) =>
    holdSlot(who, { insiderId: w.insiderId, minutes: 20, startsAt, note: '' }, { now });
  await hold(w.ben, time, NOW);
  // The mover's own live hold elsewhere is not touched.
  const own = await hold(w.asha, '2027-01-01T12:30:00.000Z', minutes(9));
  const now = minutes(11);
  expect((await getSession(w.asha, id, { now }))?.moveSlots).toContain(time);
  await moveSession(w.asha, id, time, { now });
  expect((await sessionRow(id)).starts_at).toEqual(new Date(time));
  expect((await sessionRow(own.sessionId)).status).toBe('held');
});

describe('an insider who has just stopped or been suspended', () => {
  const input = () => ({
    insiderId: w.insiderId,
    minutes: 20,
    startsAt: '2026-12-30T12:30:00.000Z',
    note: '',
  });
  const stop: [string, () => Promise<unknown>][] = [
    ['stopped', () => stopBeingInsider(w.ira, { now: NOW })],
    ['suspended', () => suspendInsider(w.insiderId, { by: 'Sana', reason: 'Test', now: NOW })],
  ];
  /** A hold written just after the holds were swept. */
  const revive = (sessionId: number) =>
    getPool().query(`UPDATE insider_sessions SET status = 'held' WHERE id = $1`, [sessionId]);

  it.each(stop)('cannot be held by a request already past the first look (%s)', async (_n, end) => {
    const real = queries.countHoldsSince;
    vi.spyOn(queries, 'countHoldsSince').mockImplementation(async (...args) => {
      await end();
      return real(...args);
    });
    expect((await rejection(holdSlot(w.ben, input(), { now: NOW }))).code).toBe('not_found');
  });

  it.each(stop)('cannot be paid for (%s)', async (_n, end) => {
    const { sessionId } = await holdSlot(w.ben, input(), { now: NOW });
    await end();
    await revive(sessionId);
    const refused = await rejection(
      payForSession(w.ben, sessionId, { agreed: true }, { now: NOW }),
    );
    expect(refused.message).toMatch(/no longer/i);
    expect((await sessionRow(sessionId)).payment_started_at).toBeNull();
  });

  it.each(stop)('a payment that arrives then goes back in full (%s)', async (_n, end) => {
    const { sessionId } = await holdSlot(w.ben, input(), { now: NOW });
    const real = new DevPayments();
    overridePorts({
      notify: { send: async () => undefined },
      payments: {
        findCharge: (reference) => real.findCharge(reference),
        refund: (request) => real.refund(request),
        charge: async (request) => {
          await end();
          await revive(sessionId);
          return real.charge(request);
        },
      },
    });
    const refused = await rejection(
      payForSession(w.ben, sessionId, { agreed: true }, { now: NOW }),
    );
    expect(refused.message).toMatch(/full refund/i);
    expect((await sessionRow(sessionId)).status).toBe('expired');
    await runInsiderUpkeep({ now: NOW });
    expect(await money()).toEqual(REFUNDED);
  });
});

describe('payments switched off while one is being checked', () => {
  const lost = async () => {
    overridePorts({
      notify: { send: async () => undefined },
      payments: {
        findCharge: async () => null,
        refund: async () => {
          throw new Error('not used');
        },
        charge: async () => {
          throw new Error('connection lost');
        },
      },
    });
    const { sessionId } = await holdSlot(
      w.ben,
      { insiderId: w.insiderId, minutes: 20, startsAt: '2026-12-30T12:30:00.000Z', note: '' },
      { now: NOW },
    );
    await rejection(payForSession(w.ben, sessionId, { agreed: true }, { now: NOW }));
    vi.stubEnv('PAYMENTS_ADAPTER', 'off');
    resetConfig();
    await runInsiderUpkeep({ now: minutes(30) });
    return sessionId;
  };

  it('is said to the candidate and listed for staff, who can let the time go', async () => {
    const sessionId = await lost();
    expect(await getSession(w.ben, sessionId, { now: minutes(30) })).toMatchObject({
      isPaymentChecking: true,
      isPaymentCheckPaused: true,
    });
    expect(await waiting(minutes(30))).toEqual([[sessionId, 'payment_unchecked']]);
    await releaseHoldByStaff(sessionId, { by: 'Sana' });
    expect((await sessionRow(sessionId)).status).toBe('expired');
    expect(await waiting(minutes(30))).toEqual([]);
    expect((await rejection(releaseHoldByStaff(id, { by: 'Sana' }))).code).toBe('conflict');
  });

  it('a payment that did go through still goes back once payments are on again', async () => {
    const sessionId = await lost();
    await releaseHoldByStaff(sessionId, { by: 'Sana' });
    vi.unstubAllEnvs();
    resetConfig();
    resetPorts();
    await new DevPayments().charge({
      userId: w.ben,
      amountMinor: 60_000,
      currency: 'INR',
      reference: `session:${sessionId}`,
    });
    const both = await accountBalance('gateway');
    await runInsiderUpkeep({ now: hours(5) });
    expect((await sessionRow(sessionId)).charge_id).not.toBeNull();
    expect(await accountBalance('gateway')).toBe(both);
    expect(await accountBalance('refunds_due')).toBe(0);
  });
});

describe('what arrives between the list and the lock stops the settlement', () => {
  /** Runs `meanwhile` once the session was listed as due, and before it is locked. */
  async function settleDuring(meanwhile: () => Promise<unknown>) {
    const real = queries.loadIdsToSettle;
    vi.spyOn(queries, 'loadIdsToSettle').mockImplementation(async (...args) => {
      const ids = await real(...args);
      expect(ids).toEqual([id]);
      await meanwhile();
      return ids;
    });
    await runInsiderUpkeep({ now: LATER });
    expect(await status()).toBe('confirmed');
    expect(await money()).toEqual(HELD);
  }
  beforeEach(addLink);

  it('a report', async () => {
    await settleDuring(() =>
      reportProblem(w.asha, { sessionId: id, category: 'conduct', details: '' }, { now: LATER }),
    );
  });

  it('the candidate’s word that they were there', async () => {
    await sayAbsent(w.ira, id, { now: END });
    await settleDuring(() => giveFeedback(w.asha, id, GOOD, { now: LATER }));
  });
});
