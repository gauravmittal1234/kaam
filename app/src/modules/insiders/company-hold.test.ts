import { afterAll, afterEach, beforeEach, expect, it } from 'vitest';
import { accountBalance } from '@/modules/ledger';
import { closeDb, getPool } from '@/lib/db';
import { COMPANY_HELD_INSIDERS_JOB, holdCompany, liftCompanyHold } from '@/modules/companies';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { captureNotices } from '@/test/hiring';
import { holdSlot, payForSession } from './booking';
import { countInsidersAt, getInsider, listInsiders } from './browse';
import { cancelSessionsOfHeldCompany } from './hold';
import { getOwnInsider } from './profile';
import { runInsiderUpkeep } from './upkeep';
import {
  addCompany,
  book,
  makeInsiderWorld,
  NOW,
  rejection,
  sessionRow,
  SLOT,
  type InsiderWorld,
} from './testing';

/** A company on hold has no insiders to show or book, and what is booked is refunded in full. */

let w: InsiderWorld;
const now = { now: NOW };
beforeEach(async () => {
  await resetDatabase();
  w = await makeInsiderWorld();
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

const hold = () => holdCompany(w.companyId, { reason: 'identity', by: 'staff:100' }, now);
const lift = () => liftCompanyHold(w.companyId, { by: 'staff:100' });
const slot = () => ({
  insiderId: w.insiderId,
  minutes: 20,
  startsAt: SLOT.toISOString(),
  note: '',
});
const refunds = async () =>
  (
    await getPool().query<{ total: number }>(
      `SELECT count(*)::int AS total FROM insider_sessions
       WHERE status = 'cancelled' AND cancelled_by = 'rolish'`,
    )
  ).rows[0]?.total;

it('its insiders are not listed or bookable, and are again once it is lifted', async () => {
  await hold();
  const list = await listInsiders(w.asha, {}, now);
  expect(list.insiders).toEqual([]);
  expect(JSON.stringify(list)).not.toContain('Tidewater');
  expect(await countInsidersAt(w.asha, w.companyId, now)).toBe(0);
  expect(await getInsider(w.asha, w.insiderId, now)).toBeNull();
  expect((await rejection(holdSlot(w.asha, slot(), now))).code).toBe('not_found');
  expect((await getOwnInsider(w.ira, now))?.state).toBe('company_on_hold');
  await lift();
  expect(await getInsider(w.asha, w.insiderId, now)).not.toBeNull();
  expect((await getOwnInsider(w.ira, now))?.state).toBe('listed');
});

it('a slot that was being paid for is not confirmed', async () => {
  const { sessionId } = await holdSlot(w.asha, slot(), now);
  await hold();
  expect((await rejection(payForSession(w.asha, sessionId, { agreed: true }, now))).code).toBe(
    'conflict',
  );
  expect((await sessionRow(sessionId)).status).not.toBe('confirmed');
});

it('booked sessions are cancelled with a full refund, once, and nobody is told why', async () => {
  const id = await book(w, w.asha);
  const waiting = await holdSlot(
    w.ben,
    { ...slot(), startsAt: new Date(SLOT.getTime() + 24 * 3_600_000).toISOString() },
    now,
  );
  await hold();
  const { rows } = await getPool().query('SELECT payload FROM jobs WHERE kind = $1', [
    COMPANY_HELD_INSIDERS_JOB,
  ]);
  expect(rows).toEqual([{ payload: { companyId: w.companyId } }]);
  const notices = captureNotices();
  await cancelSessionsOfHeldCompany(w.companyId, now);
  await cancelSessionsOfHeldCompany(w.companyId, now);
  expect(await sessionRow(id)).toMatchObject({ status: 'cancelled', cancelled_by: 'rolish' });
  expect((await sessionRow(waiting.sessionId)).status).toBe('expired');
  expect(await refunds()).toBe(1);
  // The whole price goes back and nothing is earned.
  await runInsiderUpkeep(now);
  expect(await accountBalance('gateway')).toBe(0);
  expect(-(await accountBalance('insider_payable', w.ira)) || 0).toBe(0);
  expect(notices).toHaveLength(2);
  expect(JSON.stringify(notices)).toMatch(/full refund/);
  expect(JSON.stringify(notices)).not.toMatch(/hold|Tidewater|Ira|Asha/);
});

it('a session booked here is refunded even when the insider has since moved elsewhere', async () => {
  const id = await book(w, w.asha);
  const other = await addCompany('Northlight', 'northlight');
  await getPool().query('UPDATE insider_profiles SET company_id = $1', [other]);
  await hold();
  await cancelSessionsOfHeldCompany(w.companyId, now);
  expect((await sessionRow(id)).status).toBe('cancelled');
});

it('a session that has begun is left to the usual settling, and a lifted hold cancels nothing', async () => {
  const id = await book(w, w.asha);
  await hold();
  await cancelSessionsOfHeldCompany(w.companyId, { now: new Date(SLOT.getTime() + 60_000) });
  expect((await sessionRow(id)).status).toBe('confirmed');
  await lift();
  await cancelSessionsOfHeldCompany(w.companyId, now);
  expect((await sessionRow(id)).status).toBe('confirmed');
});
