import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { addStaff, type StaffMember } from '@/lib/auth/staff';
import { closeDb } from '@/lib/db';
import { errors } from '@/lib/errors';
import { resetDatabase } from '@/test/db';
import { listStaffActions, runStaffAction } from './index';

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

  it('refuses details that hold words or secrets', async () => {
    await expect(
      runStaffAction(desk, { ...entry, detail: { body: 'the reported text' } }, async () => 1),
    ).rejects.toThrow(/must not carry/);
    expect(await listStaffActions()).toEqual([]);
  });
});
