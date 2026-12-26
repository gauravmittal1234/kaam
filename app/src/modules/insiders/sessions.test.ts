import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { accountBalance } from '@/modules/ledger';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { captureNotices } from '@/test/hiring';
import { getPayoutBalance, giveFeedback, reportProblem } from './after';
import {
  askToMove,
  cancelSession,
  getSession,
  listSessions,
  moveSession,
  sayAbsent,
  setMeetingLink,
} from './sessions';
import {
  adjustSession,
  liftSuspension,
  listInsiderReports,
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
import { getInsider } from './browse';
import { runInsiderUpkeep } from './upkeep';

const LINK = 'https://meet.example/abc-defg';
let w: InsiderWorld;
let id: number;
beforeEach(async () => {
  await resetDatabase();
  w = await makeInsiderWorld();
  id = await book(w, w.asha);
  w.notices.length = 0;
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

const before = (n: number) => minutes(-n, SLOT);
const after = (n: number) => minutes(n, SLOT);
/** Start plus twenty minutes. */
const END = after(20);
const money = async () => ({
  held: await accountBalance('gateway'),
  payout: -(await accountBalance('insider_payable', w.ira)) || 0,
});

describe('a session belongs to two people', () => {
  it('is not found by anyone else, in any way', async () => {
    const at = { now: NOW };
    expect(await getSession(w.ben, id, at)).toBeNull();
    expect(await listSessions(w.ben, at)).toEqual({ upcoming: [], past: [] });
    const tries: (() => Promise<unknown>)[] = [
      () => setMeetingLink(w.ben, id, LINK, at),
      () => moveSession(w.ben, id, '2026-12-30T12:30:00.000Z', at),
      () => askToMove(w.ben, id, at),
      () => cancelSession(w.ben, id, at),
      () => sayAbsent(w.ben, id, { now: END }),
      () =>
        giveFeedback(
          w.ben,
          id,
          { rating: 1, referralAnswer: 'not_mentioned', comment: '' },
          { now: END },
        ),
      () => reportProblem(w.ben, { sessionId: id, category: 'other', details: 'x' }, at),
      // And what only the other side may do.
      () => setMeetingLink(w.asha, id, LINK, at),
      () => askToMove(w.asha, id, at),
      () => moveSession(w.ira, id, '2026-12-30T12:30:00.000Z', at),
      () =>
        giveFeedback(
          w.ira,
          id,
          { rating: 5, referralAnswer: 'not_mentioned', comment: '' },
          { now: END },
        ),
    ];
    for (const [index, attempt] of tries.entries()) {
      expect((await rejection(attempt())).code, String(index)).toBe('not_found');
    }
  });

  it('shows each side the other’s first name only, and only their own money', async () => {
    const mine = await getSession(w.asha, id, { now: NOW });
    expect(mine).toMatchObject({ side: 'candidate', otherName: 'Ira', pricePaise: 60_000 });
    expect(mine?.payoutPaise).toBeNull();
    const theirs = await getSession(w.ira, id, { now: NOW });
    expect(theirs).toMatchObject({ side: 'insider', otherName: 'Asha', payoutPaise: 42_000 });
    expect(theirs?.pricePaise).toBeNull();
    expect(JSON.stringify([mine, theirs])).not.toMatch(/Surname|example\.test/);
    expect((await listSessions(w.ira, { now: NOW })).upcoming).toHaveLength(1);
    expect((await listSessions(w.asha, { now: hours(24, END) })).past).toHaveLength(1);
  });
});

describe('the meeting link', () => {
  it.each([
    'http://meet.example/a',
    'javascript:alert(1)',
    'https://meet.example@evil.example/a',
    'meet',
  ])('must be a plain https address: %s', async (link) => {
    expect((await rejection(setMeetingLink(w.ira, id, link, { now: NOW }))).code).toBe(
      'validation',
    );
  });

  it('reaches the candidate only from an hour before until half an hour after', async () => {
    const seen = async (now: Date) => {
      const session = await getSession(w.asha, id, { now });
      return [session?.linkState, session?.meetingLink];
    };
    expect(await seen(before(5))).toEqual(['missing', null]);
    await setMeetingLink(w.ira, id, LINK, { now: NOW });
    expect(await seen(before(60.1))).toEqual(['waiting', null]);
    expect(await seen(before(60))).toEqual(['open', LINK]);
    expect(await seen(minutes(30, END))).toEqual(['open', LINK]);
    expect(await seen(minutes(30.1, END))).toEqual(['closed', null]);
    // The insider can always check what they gave. It is in no message.
    expect((await getSession(w.ira, id, { now: NOW }))?.meetingLink).toBe(LINK);
    expect(JSON.stringify(w.notices)).not.toContain('meet.example');
    await cancelSession(w.ira, id, { now: before(50) });
    expect(await seen(before(40))).toEqual(['closed', null]);
  });
});

describe('moving', () => {
  const NEW = '2026-12-30T12:30:00.000Z';

  it('takes a free slot, twice at most, and not within a day of the start', async () => {
    await moveSession(w.asha, id, NEW, { now: NOW });
    expect(await sessionRow(id)).toMatchObject({ starts_at: new Date(NEW), move_count: 1 });
    expect(w.notices).toHaveLength(1);
    // The old slot is free again.
    await book(w, w.ben);
    expect((await rejection(moveSession(w.asha, id, SLOT.toISOString(), { now: NOW }))).code).toBe(
      'conflict',
    );
    const late = minutes(1, hours(-24, new Date(NEW)));
    const fresh = '2027-01-02T12:30:00.000Z';
    expect((await rejection(moveSession(w.asha, id, fresh, { now: late }))).code).toBe('conflict');
    await moveSession(w.asha, id, fresh, { now: hours(-24, new Date(NEW)) });
    expect((await rejection(moveSession(w.asha, id, NEW, { now: NOW }))).message).toMatch(/twice/i);
  });

  it('may overlap its own old time', async () => {
    const at = '2026-12-29T13:00:00.000Z';
    await moveSession(w.asha, id, at, { now: NOW });
    expect((await sessionRow(id)).starts_at).toEqual(new Date(at));
  });

  it('when the insider asks: any time before the start, uncounted, or a full refund', async () => {
    await askToMove(w.ira, id, { now: before(120) });
    expect(w.notices.at(-1)?.body).toMatch(/full refund/i);
    await moveSession(w.asha, id, '2026-12-31T12:30:00.000Z', { now: before(60) });
    expect(await sessionRow(id)).toMatchObject({ move_count: 0, move_requested_at: null });

    const other = await book(w, w.ben, { startsAt: new Date('2026-12-30T13:30:00Z') });
    const near = new Date('2026-12-30T13:00:00Z');
    await askToMove(w.ira, other, { now: near });
    await cancelSession(w.ben, other, { now: near });
    expect(await sessionRow(other)).toMatchObject({ status: 'cancelled' });
    expect((await money()).payout).toBe(0);
  });
});

describe('cancelling', () => {
  it.each<[string, 'asha' | 'ira', Date, number, number]>([
    ['by the candidate, a day before', 'asha', before(24 * 60), 0, 0],
    ['by the candidate, later', 'asha', before(24 * 60 - 1), 30_000, 21_000],
    ['by the insider, at the last minute', 'ira', before(1), 0, 0],
  ])('%s', async (_name, who, now, held, payout) => {
    await cancelSession(w[who], id, { now });
    await runInsiderUpkeep({ now });
    expect(await money()).toEqual({ held, payout });
    expect(await accountBalance('unearned')).toBe(0);
    expect(await accountBalance('refunds_due')).toBe(0);
    // Twice changes nothing, and the slot is free again.
    expect((await rejection(cancelSession(w[who], id, { now }))).code).toBe('conflict');
    expect(await money()).toEqual({ held, payout });
  });

  it('is not possible once it has started', async () => {
    expect((await rejection(cancelSession(w.asha, id, { now: SLOT }))).code).toBe('conflict');
  });

  it('settles once when both press it at the same moment', async () => {
    await Promise.allSettled([
      cancelSession(w.asha, id, { now: before(60) }),
      cancelSession(w.ira, id, { now: before(60) }),
    ]);
    const { rows } = await getPool().query(
      `SELECT count(*)::int AS n FROM ledger_transactions WHERE kind = 'settle'`,
    );
    expect(rows[0]).toEqual({ n: 1 });
  });
});

describe('when someone does not come', () => {
  it('can be said from ten minutes in, and the other side hears of it', async () => {
    expect((await rejection(sayAbsent(w.asha, id, { now: after(9) }))).code).toBe('conflict');
    await sayAbsent(w.asha, id, { now: after(10) });
    expect(w.notices).toHaveLength(1);
    expect(w.notices[0]?.body).toMatch(/24 hours/);
  });

  it('refunds the candidate a day later if the insider does not object', async () => {
    await sayAbsent(w.asha, id, { now: END });
    await runInsiderUpkeep({ now: hours(23.9, END) });
    expect((await sessionRow(id)).status).toBe('confirmed');
    await runInsiderUpkeep({ now: hours(24, END) });
    expect((await sessionRow(id)).status).toBe('insider_no_show');
    expect(await money()).toEqual({ held: 0, payout: 0 });
  });

  it('pays the insider when the candidate did not come', async () => {
    // Without a link nobody could join, and a person decides (see fairness.test.ts).
    await setMeetingLink(w.ira, id, LINK, { now: NOW });
    await sayAbsent(w.ira, id, { now: END });
    await runInsiderUpkeep({ now: hours(24, END) });
    expect((await sessionRow(id)).status).toBe('candidate_no_show');
    expect(await money()).toEqual({ held: 60_000, payout: 42_000 });
  });

  it('waits for a person at Rolish when each says it of the other', async () => {
    await sayAbsent(w.asha, id, { now: END });
    await sayAbsent(w.ira, id, { now: minutes(5, END) });
    await runInsiderUpkeep({ now: hours(100, END) });
    expect((await sessionRow(id)).status).toBe('confirmed');
    const [report] = await listInsiderReports();
    expect(report).toMatchObject({ sessionId: id, category: 'absence' });
    await settleSessionByStaff(id, 'insider_no_show', { by: 'Sana', now: hours(100, END) });
    await resolveInsiderReport(report!.id, {
      resolution: 'action_taken',
      by: 'Sana',
      now: hours(100, END),
    });
    await runInsiderUpkeep({ now: hours(101, END) });
    expect(await money()).toEqual({ held: 0, payout: 0 });
    expect(await listInsiderReports()).toEqual([]);
  });
});

describe('after the session', () => {
  const good = { rating: 5, referralAnswer: 'not_mentioned', comment: 'Clear and kind.' };

  it('settles by itself a day after the end, or as soon as the candidate gives feedback', async () => {
    await runInsiderUpkeep({ now: hours(23.9, END) });
    expect((await money()).payout).toBe(0);
    expect((await rejection(giveFeedback(w.asha, id, good, { now: after(19) }))).code).toBe(
      'conflict',
    );
    await giveFeedback(w.asha, id, good, { now: END });
    expect((await sessionRow(id)).status).toBe('completed');
    expect((await money()).payout).toBe(42_000);
    const second = await book(w, w.ben, { startsAt: new Date('2026-12-30T12:30:00Z') });
    await setMeetingLink(w.ira, second, LINK, { now: NOW });
    await runInsiderUpkeep({ now: new Date('2026-12-31T12:50:00Z') });
    expect((await sessionRow(second)).status).toBe('completed');
    expect(await getPayoutBalance(w.ira)).toMatchObject({
      balancePaise: 84_000,
      lines: [{ sessionId: second, amountPaise: 42_000 }, { sessionId: id }],
    });
    expect((await getPayoutBalance(w.asha)).balancePaise).toBe(0);
  });

  it('keeps feedback from the insider, and takes it once', async () => {
    await giveFeedback(w.asha, id, { ...good, rating: 2, comment: 'Not useful.' }, { now: END });
    const theirs = await getSession(w.ira, id, { now: hours(1, END) });
    expect(JSON.stringify(theirs)).not.toMatch(/Not useful|rating/);
    expect((await rejection(giveFeedback(w.asha, id, good, { now: END }))).code).toBe('conflict');
  });

  it('holds the money and opens a report when money was asked for a referral', async () => {
    await giveFeedback(w.asha, id, { ...good, referralAnswer: 'asked_for_money' }, { now: END });
    await runInsiderUpkeep({ now: hours(48, END) });
    expect((await sessionRow(id)).status).toBe('confirmed');
    expect(await listInsiderReports()).toMatchObject([
      { category: 'paid_referral', sessionId: id, aboutUserId: w.ira },
    ]);
  });

  it('holds the money while any report is open, and settles once it is closed', async () => {
    await setMeetingLink(w.ira, id, LINK, { now: NOW });
    const { reportId } = await reportProblem(
      w.asha,
      { sessionId: id, category: 'conduct', details: 'They shouted.' },
      { now: END },
    );
    await runInsiderUpkeep({ now: hours(48, END) });
    expect((await money()).payout).toBe(0);
    await resolveInsiderReport(reportId, {
      resolution: 'no_action',
      by: 'Sana',
      now: hours(49, END),
    });
    await runInsiderUpkeep({ now: hours(49, END) });
    expect((await money()).payout).toBe(42_000);
  });

  it('lets a candidate report an insider they have not booked, but not one they cannot see', async () => {
    await reportProblem(
      w.ben,
      { insiderId: w.insiderId, category: 'impersonation', details: '' },
      { now: NOW },
    );
    expect(await listInsiderReports()).toHaveLength(1);
    const unseen = reportProblem(
      w.ira,
      { insiderId: w.insiderId, category: 'other', details: '' },
      { now: NOW },
    );
    expect((await rejection(unseen)).code).toBe('not_found');
  });
});

describe('staff decisions', () => {
  const by = { by: 'Sana', now: hours(48, END) };

  it('can correct what was refunded and paid, to a total, and never below what was given back', async () => {
    await setMeetingLink(w.ira, id, LINK, { now: NOW });
    await runInsiderUpkeep({ now: hours(24, END) });
    await adjustSession(id, { refundPaise: 60_000, payoutPaise: 21_000 }, by);
    await adjustSession(id, { refundPaise: 60_000, payoutPaise: 21_000 }, by);
    await runInsiderUpkeep({ now: hours(49, END) });
    expect(await money()).toEqual({ held: 0, payout: 21_000 });
    expect((await rejection(adjustSession(id, { refundPaise: 0, payoutPaise: 0 }, by))).code).toBe(
      'validation',
    );
    expect(
      (await rejection(adjustSession(id, { refundPaise: 60_001, payoutPaise: 0 }, by))).code,
    ).toBe('validation');
  });

  it('suspending hides the insider and gives every coming candidate their money back', async () => {
    await suspendInsider(w.insiderId, { by: 'Sana', reason: 'Sold a referral', now: before(60) });
    await runInsiderUpkeep({ now: before(59) });
    expect(await sessionRow(id)).toMatchObject({ status: 'cancelled', cancelled_by: 'rolish' });
    expect(await money()).toEqual({ held: 0, payout: 0 });
    expect(await getInsider(w.ben, w.insiderId, { now: NOW })).toBeNull();
    await liftSuspension(w.insiderId, { by: 'Sana' });
    expect(await getInsider(w.ben, w.insiderId, { now: NOW })).not.toBeNull();
  });
});

describe('reminders', () => {
  it('go to both a day and an hour before, once each, and again after a move', async () => {
    w.notices = captureNotices();
    await runInsiderUpkeep({ now: before(24 * 60 + 1) });
    expect(w.notices).toHaveLength(0);
    await Promise.all([
      runInsiderUpkeep({ now: before(24 * 60) }),
      runInsiderUpkeep({ now: before(24 * 60) }),
    ]);
    expect(w.notices).toHaveLength(2);
    await runInsiderUpkeep({ now: before(60) });
    await runInsiderUpkeep({ now: before(30) });
    expect(w.notices).toHaveLength(4);
    expect(new Set(w.notices.map((notice) => notice.to)).size).toBe(2);
    expect(JSON.stringify(w.notices)).not.toMatch(/Ira|Asha|Tidewater/);
    await askToMove(w.ira, id, { now: before(20) });
    await moveSession(w.asha, id, '2026-12-31T12:30:00.000Z', { now: before(10) });
    w.notices.length = 0;
    await runInsiderUpkeep({ now: new Date('2026-12-30T12:30:00Z') });
    expect(w.notices).toHaveLength(2);
  });
});
