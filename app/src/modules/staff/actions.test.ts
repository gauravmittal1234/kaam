import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { addStaff, type StaffMember } from '@/lib/auth/staff';
import { closeDb, getPool } from '@/lib/db';
import { errors } from '@/lib/errors';
import { listDailySpend } from '@/modules/ai-spend';
import { findInsiders } from '@/modules/insiders';
import { addInsider } from '@/modules/insiders/testing';
import { resetDatabase } from '@/test/db';
import { captureNotices } from '@/test/hiring';
import { listStaffActions, listStaffActors, recordOpened, runStaffAction } from './index';

let desk: StaffMember;
beforeEach(async () => {
  await resetDatabase();
  desk = await addStaff('desk.one@staff.example.test', 'Desk One');
});
afterAll(() => closeDb());

const entry = { action: 'company.approve', subjectType: 'company', subjectId: 100 };

describe('the record of staff actions', () => {
  it('says who, what, when and how it ended, newest first', async () => {
    expect(await runStaffAction(desk, entry, async () => 'result')).toBe('result');
    await expect(
      runStaffAction(desk, { ...entry, detail: { reason: 'terms' } }, async () => {
        throw errors.notFound('Gone.');
      }),
    ).rejects.toThrow('Gone.');
    await expect(
      runStaffAction(desk, entry, async () => {
        throw new Error('database down');
      }),
    ).rejects.toThrow();
    const log = await listStaffActions();
    expect(log.map((row) => row.outcome)).toEqual(['failed', 'refused', 'done']);
    expect(log[1]).toMatchObject({
      staffName: 'Desk One',
      action: 'company.approve',
      subjectType: 'company',
      subjectId: 100,
      detail: { reason: 'terms' },
      createdAt: expect.any(Date),
    });
  });

  it('is written before the work, so an action that never came back still shows', async () => {
    await runStaffAction(desk, entry, async () => {
      expect((await listStaffActions())[0]?.outcome).toBe('started');
    });
  });

  it('says who read a private record, once an hour', async () => {
    const opened = { action: 'group_report.open', type: 'group_report', id: 104 };
    await recordOpened(desk, opened);
    await recordOpened(desk, opened);
    await recordOpened(desk, { ...opened, id: 105 });
    expect((await listStaffActions()).map((row) => row.subjectId)).toEqual([105, 104]);
  });

  it('is read by person, by part of the desk and by record', async () => {
    const other = await addStaff('desk.two@staff.example.test', 'Desk Two');
    await runStaffAction(desk, entry, async () => 1);
    await runStaffAction(other, { ...entry, subjectId: 101 }, async () => 1);
    await recordOpened(other, { action: 'waitlist.open' });
    const ids = async (options: Parameters<typeof listStaffActions>[0]) =>
      (await listStaffActions(options)).map(({ staffName, action }) => `${staffName}: ${action}`);
    expect(await ids({ staffMemberId: desk.id })).toEqual(['Desk One: company.approve']);
    expect(await ids({ areas: ['waitlist'] })).toEqual(['Desk Two: waitlist.open']);
    expect(await ids({ subject: { type: 'company', id: 100 } })).toEqual([
      'Desk One: company.approve',
    ]);
    expect((await listStaffActors()).map(({ name }) => name)).toEqual(['Desk One', 'Desk Two']);
  });

  it('refuses details that hold words or secrets', async () => {
    await expect(
      runStaffAction(desk, { ...entry, detail: { body: 'the reported text' } }, async () => 1),
    ).rejects.toThrow(/must not carry/);
    expect(await listStaffActions()).toEqual([]);
  });
});

describe('what the desk shows beside its queues', () => {
  it('gives a figure for every day, also the ones without a call', async () => {
    await getPool().query(
      `INSERT INTO ai_spend (day, task, model, calls, cost_micros)
       VALUES ('2026-12-26', 'a', 'm', 1, 1500000), ('2026-12-26', 'b', 'm', 1, 500000)`,
    );
    expect(await listDailySpend(new Date('2026-12-27T06:00:00Z'), 3)).toEqual([
      { day: '2026-12-25', dollars: 0 },
      { day: '2026-12-26', dollars: 2 },
      { day: '2026-12-27', dollars: 0 },
    ]);
  });

  it('finds insiders by company, and those who are suspended without a search', async () => {
    captureNotices();
    await getPool().query(
      `INSERT INTO companies (name, website_domain) VALUES ('Tide 100% (fictional)', 'tide.example')`,
    );
    const { insiderId } = await addInsider('ira', 'ira@tide.example');
    expect(await findInsiders('TIDE')).toMatchObject([
      { insiderId, companyName: 'Tide 100% (fictional)', isSuspended: false, sessions: 0 },
    ]);
    // What a pattern would mean, means itself here.
    expect(await findInsiders('100%')).toHaveLength(1);
    expect(await findInsiders('T_de')).toEqual([]);
    expect(await findInsiders()).toEqual([]);
    await getPool().query('UPDATE insider_profiles SET suspended_at = now()');
    expect(await findInsiders()).toMatchObject([{ insiderId, isSuspended: true }]);
  });
});
