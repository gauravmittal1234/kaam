import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb } from '@/lib/db';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import {
  adjustSession,
  getSessionForStaff,
  insiderReportsQueue,
  listInsiderReports,
  listReportNames,
  objectToAbsence,
  reportProblem,
  resolveInsiderReport,
  sayAbsent,
  settleSessionByStaff,
  waitingSessionsQueue,
} from './index';
import { book, hours, makeInsiderWorld, NOW, rejection, type InsiderWorld } from './testing';

let w: InsiderWorld;
let sessionId: number;
beforeEach(async () => {
  await resetDatabase();
  w = await makeInsiderWorld();
  sessionId = await book(w, w.asha);
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

it('shows staff the money and the state of one session, and nobody’s name or note', async () => {
  const before = await getSessionForStaff(sessionId);
  expect(before).toMatchObject({
    sessionId,
    insiderId: w.insiderId,
    status: 'confirmed',
    pricePaise: 60_000,
    payoutPaise: 42_000,
    settled: null,
  });
  expect(JSON.stringify(before)).not.toMatch(/Asha|Ira|example|plan its work/);
  await settleSessionByStaff(sessionId, 'completed', { by: 'staff:100', now: NOW });
  expect((await getSessionForStaff(sessionId)).settled).toEqual({
    refundPaise: 0,
    payoutPaise: 42_000,
  });
  await adjustSession(
    sessionId,
    { refundPaise: 30_000, payoutPaise: 42_000 },
    { by: 'staff:100', now: NOW },
  );
  expect((await getSessionForStaff(sessionId)).settled).toEqual({
    refundPaise: 30_000,
    payoutPaise: 42_000,
  });
  expect((await rejection(getSessionForStaff(2_000_000))).code).toBe('not_found');
});

it('says who reported whom, by the names they gave and no address', async () => {
  await reportProblem(w.asha, { insiderId: w.insiderId, category: 'conduct', details: 'x' });
  const [report] = await listInsiderReports();
  const names = (await listReportNames([report!.id])).get(report!.id);
  expect(names?.by.insider).toBeNull();
  expect(names?.about.name).toBe('Ira');
  expect(names?.about.insider?.companyName).toBeTruthy();
  expect(JSON.stringify(names)).not.toContain('@');
  expect((await listReportNames([])).size).toBe(0);
});

describe('the staff queue', () => {
  it('holds open reports only', async () => {
    expect(await insiderReportsQueue.load(NOW)).toEqual([]);
    await reportProblem(w.asha, { insiderId: w.insiderId, category: 'conduct', details: 'x' });
    const [item] = await insiderReportsQueue.load(NOW);
    expect(item?.clocks).toEqual([]);
    await resolveInsiderReport(item!.id, { by: 'staff:100', resolution: 'no_action' });
    expect(await insiderReportsQueue.load(NOW)).toEqual([]);
  });

  it('holds a session from the moment the two disagree until a person has decided', async () => {
    const after = hours(100);
    await sayAbsent(w.asha, sessionId, { now: after });
    expect(await waitingSessionsQueue.load(after)).toEqual([]);
    await objectToAbsence(w.ira, sessionId, { now: after });
    expect(await waitingSessionsQueue.load(after)).toEqual([{ id: sessionId, clocks: [] }]);
    await settleSessionByStaff(sessionId, 'completed', { by: 'staff:100', now: after });
    expect(await waitingSessionsQueue.load(after)).toEqual([]);
  });
});
