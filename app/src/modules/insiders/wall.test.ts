import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { addVerifiedHiringUser } from '@/test/hiring';
import * as insiders from './index';
import {
  book,
  EVERY_EVENING,
  makeInsiderWorld,
  NOW,
  PROFILE,
  rejection,
  SLOT,
  type InsiderWorld,
} from './testing';

/**
 * BINDING RULE: an insider's employer must not learn of it from Rolish. No hiring account
 * can list, open or book an insider, and no hiring-side, public or API code reads these
 * tables. Two walls: every function that takes a user checks the stored kind of account,
 * and nothing on the other side imports this module or names its tables.
 */

const SRC = path.resolve(process.cwd(), 'src');
function sourceFiles(target: string): string[] {
  if (statSync(target).isDirectory()) {
    return readdirSync(target).flatMap((name) => sourceFiles(path.join(target, name)));
  }
  return /\.(ts|tsx)$/.test(target) && !/\.test\.tsx?$/.test(target) ? [target] : [];
}
const relative = (file: string) => path.relative(SRC, file).split(path.sep).join('/');
const text = (file: string) => readFileSync(file, 'utf8');

/** Staff functions take no user. Only the staff desk may call them (checked below). */
const STAFF = [
  'adjustSession',
  'fixPayout',
  'findInsiders',
  'getSessionForStaff',
  'liftSuspension',
  'listInsiderReports',
  'listOwed',
  'listPayouts',
  'listReportNames',
  'listWaitingSessions',
  'markPayoutSentByHand',
  'payInsiderNow',
  'releaseHoldByStaff',
  'resolveInsiderReport',
  'settleSessionByStaff',
  'suspendInsider',
];
/** Reads configuration only. */
const PURE = ['bookingMode', 'isBookingOn', 'paymentsMode', 'payoutsMode'];
/** The payment service speaking, not a person: what it may say is in `razorpay-flow.test.ts`. */
const SERVICE = ['acceptPaymentNotice', 'finishReturn'];

afterEach(() => resetPorts());
afterAll(() => closeDb());

describe('a hiring account at the insider’s own company', () => {
  let w: InsiderWorld;
  let h: number;
  let sessionId: number;
  beforeEach(async () => {
    await resetDatabase();
    w = await makeInsiderWorld();
    sessionId = await book(w, w.asha);
    h = (await addVerifiedHiringUser('priya', 'priya@tidewater.example', { now: NOW })).user.id;
    // The worst case: an insider profile has somehow been written for the hiring account.
    await getPool().query(
      `INSERT INTO insider_profiles (user_id, company_id, first_name, role_title, topics, languages,
         session_minutes, prices_paise, terms_version, terms_accepted_at)
       VALUES ($1, $2, 'Priya', 'Head', '{team}', '{en}', '{20}', '{60000}', 'x', now())`,
      [h, w.companyId],
    );
  });

  it('is refused by every function that takes a user', async () => {
    const at = { now: NOW };
    const feedback = { rating: 5, referralAnswer: 'not_mentioned', comment: '' };
    const calls: Record<string, () => Promise<unknown>> = {
      askToMove: () => insiders.askToMove(h, sessionId, at),
      cancelSession: () => insiders.cancelSession(h, sessionId, at),
      confirmInsiderWorkCode: () => insiders.confirmInsiderWorkCode(h, '12345678', at),
      countInsidersAt: () => insiders.countInsidersAt(h, w.companyId, at),
      getInsider: () => insiders.getInsider(h, w.insiderId, at),
      getOwnInsider: () => insiders.getOwnInsider(h, at),
      getPayoutBalance: () => insiders.getPayoutBalance(h),
      getSession: () => insiders.getSession(h, sessionId, at),
      giveFeedback: () => insiders.giveFeedback(h, sessionId, feedback, at),
      hasComingBooking: () => insiders.hasComingBooking(h),
      hasInsiderPlace: () => insiders.hasInsiderPlace(h),
      holdSlot: () =>
        insiders.holdSlot(
          h,
          { insiderId: w.insiderId, minutes: 20, startsAt: SLOT.toISOString() },
          at,
        ),
      listInsiders: () => insiders.listInsiders(h, {}, at),
      listSessions: () => insiders.listSessions(h, at),
      moveSession: () => insiders.moveSession(h, sessionId, SLOT.toISOString(), at),
      objectToAbsence: () => insiders.objectToAbsence(h, sessionId, at),
      payForSession: () => insiders.payForSession(h, sessionId, { agreed: true }, at),
      releaseHold: () => insiders.releaseHold(h, sessionId, at),
      reportProblem: () => insiders.reportProblem(h, { insiderId: w.insiderId, category: 'other' }),
      requestInsiderWorkCode: () =>
        insiders.requestInsiderWorkCode(h, 'x@tidewater.example', { ip: null, now: NOW }),
      getEarnings: () => insiders.getEarnings(h, at),
      getSessionNote: () => insiders.getSessionNote(h, sessionId),
      getStatement: () => insiders.getStatement(h, '2026-12', at),
      removePayoutDetails: () => insiders.removePayoutDetails(h),
      savePayoutDetails: () => insiders.savePayoutDetails(h, {}, at),
      saveSessionNote: () => insiders.saveSessionNote(h, sessionId, 'x'),
      saveAvailability: () => insiders.saveAvailability(h, EVERY_EVENING, at),
      saveInsiderProfile: () => insiders.saveInsiderProfile(h, PROFILE, at),
      sayAbsent: () => insiders.sayAbsent(h, sessionId, at),
      setMeetingLink: () => insiders.setMeetingLink(h, sessionId, 'https://meet.example/a', at),
      setPaused: () => insiders.setPaused(h, true),
      stopBeingInsider: () => insiders.stopBeingInsider(h, at),
    };
    // Nothing exported is left out of this test.
    const exported = Object.entries(insiders)
      .filter(([name, value]) => typeof value === 'function' && !STAFF.includes(name))
      .map(([name]) => name)
      .filter((name) => ![...PURE, ...SERVICE].includes(name));
    expect(Object.keys(calls).sort()).toEqual(exported.sort());
    for (const [name, call] of Object.entries(calls)) {
      expect((await rejection(call())).code, name).toBe('forbidden');
    }
  });
});

describe('who can reach the module', () => {
  const outside = sourceFiles(SRC).filter(
    (file) => !relative(file).startsWith('modules/insiders/'),
  );

  it('is imported only by candidate screens, their actions, the staff desk and the worker', () => {
    const allowed = [
      'app/(candidate)/',
      'app/(candidate-records)/',
      'app/(staff)/',
      'app/actions/insiders.ts',
      'app/api/payments/',
      // A candidate's own connected assistant: candidate accounts only, read only.
      'modules/assistant/',
      // Whether to show the way in. Candidate accounts only: see openings.test.ts.
      'modules/openings/',
      'worker/handlers.ts',
      'worker/main.ts',
    ];
    const strangers = outside
      .filter((file) => /modules\/insiders/.test(text(file)))
      .map(relative)
      .filter((name) => !allowed.some((prefix) => name.startsWith(prefix)));
    expect(strangers).toEqual([]);
  });

  it('has tables that nothing else names, apart from the test set-up', () => {
    const named = outside
      .filter((file) =>
        /\binsider_(profiles|sessions|session_notes|feedback|reports|availability|payouts|payout_details)/.test(
          text(file),
        ),
      )
      .map(relative);
    expect(named).toEqual(['test/tables.ts']);
  });

  it('keeps the staff functions away from everything a user can reach', () => {
    const calls = new RegExp(`\\b(${STAFF.join('|')})\\b`);
    const screens = sourceFiles(path.join(SRC, 'app')).concat(
      sourceFiles(path.join(SRC, 'modules/insiders/components')),
    );
    expect(screens.length).toBeGreaterThan(50);
    const callers = screens.filter((file) => calls.test(text(file))).map(relative);
    // Only the staff desk, where every page and action checks for staff first.
    expect(callers.filter((name) => !name.startsWith('app/(staff)/'))).toEqual([]);
  });
});
