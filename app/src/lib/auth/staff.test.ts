import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import type { AppError } from '@/lib/errors';
import type { Notice } from '@/ports/notify';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { captureNotices, codeIn } from '@/test/hiring';
import { createTestUser } from '@/test/users';
import { requestSignInCode, verifySignInCode } from './service';
import { createSession, getSessionUser } from './sessions';
import {
  addStaff,
  createStaffSession,
  getSessionStaff,
  listStaff,
  removeStaff,
  revokeStaffSession,
  STAFF_SESSION_TTL_MS,
} from './staff';

const NOW = new Date('2026-12-27T06:00:00Z');
const later = (ms: number) => new Date(NOW.getTime() + ms);
const EMAIL = 'desk.one@staff.example.test';
let notices: Notice[];

async function codeOf(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (error) {
    return (error as AppError).code;
  }
  return 'no error';
}
async function signIn(email: string, now = NOW, accountKind: 'candidate' | 'hiring' = 'candidate') {
  const { requestToken } = await requestSignInCode({ email, accountKind, ip: null }, { now });
  return verifySignInCode({ email, code: codeIn(notices.at(-1)), requestToken }, { now });
}
const count = async (table: string) =>
  (await getPool().query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`)).rows[0]?.n;

beforeEach(async () => {
  await resetDatabase();
  notices = captureNotices();
});
afterAll(async () => {
  resetPorts();
  await closeDb();
});

describe('who is staff', () => {
  it('is added, listed and removed by address, and each is on the record without the address', async () => {
    await addStaff(' Desk.One@Staff.Example.Test ', 'Desk One');
    expect(await listStaff()).toMatchObject([{ email: EMAIL, name: 'Desk One' }]);
    await removeStaff(EMAIL);
    expect(await listStaff()).toEqual([]);
    const { rows } = await getPool().query('SELECT action, detail FROM audit_logs ORDER BY id');
    expect(rows.map((row) => row.action)).toEqual(['staff.added', 'staff.removed']);
    expect(JSON.stringify(rows)).not.toContain('staff.example');
  });

  it('cannot be someone who already has an ordinary account', async () => {
    await createTestUser('asha');
    expect(await codeOf(addStaff('asha@example.test', 'Asha'))).toBe('conflict');
    expect(await listStaff()).toEqual([]);
  });

  it('refuses a bad address, a second add and removing someone who is not staff', async () => {
    expect(await codeOf(addStaff('nonsense', 'X Y'))).toBe('validation');
    await addStaff(EMAIL, 'Desk One');
    expect(await codeOf(addStaff(EMAIL, 'Desk One'))).toBe('conflict');
    expect(await codeOf(removeStaff('nobody@staff.example.test'))).toBe('not_found');
  });
});

describe('signing in as staff', () => {
  it('uses the same emailed code and makes no ordinary account or session', async () => {
    await addStaff(EMAIL, 'Desk One');
    const result = await signIn(EMAIL);
    expect(result.kind).toBe('staff');
    // The message says nothing about staff.
    expect(JSON.stringify(notices)).not.toMatch(/"(subject|body)":"[^"]*staff/i);
    expect(await count('users')).toBe(0);
    expect(await count('sessions')).toBe(0);
    expect(await getSessionStaff(result.sessionToken, { now: NOW })).toMatchObject({
      email: EMAIL,
    });
    // And the token is worth nothing as an ordinary session.
    expect(await getSessionUser(result.sessionToken, { now: NOW })).toBeNull();
  });

  it('never happens for a candidate or a hiring account', async () => {
    for (const [email, kind] of [
      ['asha@example.test', 'candidate'],
      ['hira@example.test', 'hiring'],
    ] as const) {
      const result = await signIn(email, NOW, kind);
      expect(result.kind).toBe('account');
      expect(await getSessionStaff(result.sessionToken, { now: NOW })).toBeNull();
    }
    expect(await count('staff_members')).toBe(0);
    expect(await count('staff_sessions')).toBe(0);
  });

  it('ends after eight hours', async () => {
    await addStaff(EMAIL, 'Desk One');
    const { sessionToken } = await signIn(EMAIL);
    expect(STAFF_SESSION_TTL_MS).toBe(8 * 3_600_000);
    expect(
      await getSessionStaff(sessionToken, { now: later(STAFF_SESSION_TTL_MS - 1) }),
    ).toBeTruthy();
    expect(await getSessionStaff(sessionToken, { now: later(STAFF_SESSION_TTL_MS) })).toBeNull();
  });

  it('ends at once when the person is removed, and does not come back when they are added again', async () => {
    await addStaff(EMAIL, 'Desk One');
    const { sessionToken } = await signIn(EMAIL);
    // Even with the session row untouched, the member row decides.
    await getPool().query('UPDATE staff_members SET removed_at = now()');
    expect(await getSessionStaff(sessionToken, { now: NOW })).toBeNull();
    await getPool().query('UPDATE staff_members SET removed_at = NULL');
    await removeStaff(EMAIL);
    await addStaff(EMAIL, 'Desk One');
    expect(await getSessionStaff(sessionToken, { now: NOW })).toBeNull();
  });

  it('after removal the address is an ordinary new person', async () => {
    await addStaff(EMAIL, 'Desk One');
    await removeStaff(EMAIL);
    expect((await signIn(EMAIL)).kind).toBe('account');
  });

  it('ends on sign-out, and a made-up token is nobody', async () => {
    await addStaff(EMAIL, 'Desk One');
    const [member] = await listStaff();
    const { token } = await createStaffSession(member!.id, { now: NOW });
    await revokeStaffSession(token, { now: NOW });
    expect(await getSessionStaff(token, { now: NOW })).toBeNull();
    expect(await getSessionStaff('made-up', { now: NOW })).toBeNull();
    expect(await getSessionStaff(undefined, { now: NOW })).toBeNull();
    // An ordinary session token is not a staff one either.
    const user = await createSession(await createTestUser('ben'), { now: NOW });
    expect(await getSessionStaff(user.token, { now: NOW })).toBeNull();
  });
});
