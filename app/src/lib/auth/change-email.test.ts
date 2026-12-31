import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import type { User } from '@/lib/db/schema';
import type { Notice } from '@/ports/notify';
import { overridePorts, resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { addHiringUser, captureNotices, codeIn, loadUser } from '@/test/hiring';
import { createTestUser } from '@/test/users';
import { changeEmail, MAX_CHANGES_ASKED, requestEmailChange } from './change-email';
import { MAX_CODE_ATTEMPTS } from './codes';
import {
  MAX_CODES_PER_EMAIL_PER_ADDRESS,
  MAX_FAILURES_PER_EMAIL,
  RATE_WINDOW_MS,
  requestSignInCode,
  verifySignInCode,
} from './service';
import { createSession, getSessionUser } from './sessions';
import { addStaff } from './staff';

const NOW = new Date('2026-12-31T10:00:00Z');
const NEW = 'asha.new@example.test';
const later = (ms: number) => new Date(NOW.getTime() + ms);
const TAKEN_OR_WRONG = /not right or has expired/;

let notices: Notice[];
let asha: User;
let session: string;

beforeEach(async () => {
  await resetDatabase();
  notices = captureNotices();
  asha = await loadUser(await createTestUser('asha'));
  session = (await createSession(asha.id, { now: NOW })).token;
});
afterAll(async () => {
  resetPorts();
  await closeDb();
});

const ask = (
  newEmail = NEW,
  { user = asha, token = session, now = NOW, ip = null as string | null } = {},
) => requestEmailChange(user, { newEmail, sessionToken: token, ip }, { now });
const change = (code: string, { newEmail = NEW, user = asha, token = session, now = NOW } = {}) =>
  changeEmail(user, { newEmail, code, sessionToken: token }, { now });
const emailOf = async (user = asha) => (await loadUser(user.id)).email;
const wrongFor = (code: string) => (code === '11111111' ? '22222222' : '11111111');
const actions = async () =>
  (
    await getPool().query<{ action: string; actor_user_id: number; detail: object }>(
      `SELECT action, actor_user_id, detail FROM audit_logs WHERE action LIKE 'account.email%' ORDER BY id`,
    )
  ).rows;

describe('changing the sign-in email', () => {
  it('sends the code to the new address, then moves the account and tells the old one', async () => {
    const elsewhere = (await createSession(asha.id, { now: NOW })).token;
    await ask('  Asha.New@Example.Test ');
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({ channel: 'email', to: NEW });
    expect(await emailOf()).toBe(asha.email);

    const { sessionToken } = await change(codeIn(notices[0]));
    expect(await emailOf()).toBe(NEW);
    // Every session ends. This browser goes on with a new one.
    expect(await getSessionUser(elsewhere, { now: NOW })).toBeNull();
    expect(await getSessionUser(session, { now: NOW })).toBeNull();
    expect((await getSessionUser(sessionToken, { now: NOW }))?.id).toBe(asha.id);
    // The old address hears of it, without the new one.
    expect(notices).toHaveLength(2);
    expect(notices[1]!.to).toBe(asha.email);
    expect(`${notices[1]!.subject} ${notices[1]!.body}`).not.toContain(NEW);

    const log = await actions();
    expect(log.map((row) => row.action)).toEqual(['account.email_changed']);
    expect(log[0]!.actor_user_id).toBe(asha.id);
    expect(JSON.stringify(log)).not.toContain('@');
  });

  it('signs in with the new address from then on, into the same account', async () => {
    await ask();
    await change(codeIn(notices.at(-1)));
    const { requestToken } = await requestSignInCode(
      { email: NEW, accountKind: 'candidate', ip: null },
      { now: NOW },
    );
    const back = await verifySignInCode(
      { email: NEW, code: codeIn(notices.at(-1)), requestToken },
      { now: NOW },
    );
    expect(back.kind === 'account' && back.user.id).toBe(asha.id);
  });

  it('refuses what is no address, and the address they already use', async () => {
    await expect(ask('not an address')).rejects.toThrow(/valid email/);
    await expect(ask(asha.email.toUpperCase())).rejects.toThrow(/already/);
    expect(notices).toHaveLength(0);
  });

  it('is for candidates: a hiring account is tied to its work email', async () => {
    const recruiter = await addHiringUser('ravi');
    await expect(ask(NEW, { user: recruiter })).rejects.toThrow();
    expect(notices).toHaveLength(0);
  });

  it('keeps the change when the old address cannot be told', async () => {
    await ask();
    const code = codeIn(notices.at(-1));
    overridePorts({ notify: { send: () => Promise.reject(new Error('No answer.')) } });
    await change(code);
    expect(await emailOf()).toBe(NEW);
  });
});

describe('an address already in use', () => {
  it('looks the same to who asked, and only its owner is told', async () => {
    const ben = await loadUser(await createTestUser('ben'));
    const free = await ask();
    const taken = await ask(ben.email);
    expect(taken).toEqual(free);
    expect(notices.at(-1)!.to).toBe(ben.email);
    expect(codeIn(notices.at(-1))).toBe('');
    await expect(change('12345678', { newEmail: ben.email })).rejects.toThrow(TAKEN_OR_WRONG);
    // The same words as for a wrong code to a free address.
    await expect(change(wrongFor(codeIn(notices[0])))).rejects.toThrow(TAKEN_OR_WRONG);
    expect(await emailOf(ben)).toBe(ben.email);
  });

  it('counts staff as in use', async () => {
    await addStaff('staff@example.test', 'Staff Person');
    await ask('staff@example.test');
    expect(codeIn(notices.at(-1))).toBe('');
  });

  it('is refused even with a right code when somebody took it in between', async () => {
    await ask();
    const code = codeIn(notices.at(-1));
    await getPool().query(`UPDATE users SET email = $1 WHERE id = $2`, [
      NEW,
      await createTestUser('ben'),
    ]);
    await expect(change(code)).rejects.toThrow();
    expect(await emailOf()).toBe(asha.email);
  });

  it('goes to one of two who ask for it at once', async () => {
    const ben = await loadUser(await createTestUser('ben'));
    const benToken = (await createSession(ben.id, { now: NOW })).token;
    await ask();
    const forAsha = codeIn(notices.at(-1));
    await ask(NEW, { user: ben, token: benToken });
    const forBen = codeIn(notices.at(-1));
    const done = await Promise.allSettled([
      change(forAsha),
      change(forBen, { user: ben, token: benToken }),
    ]);
    expect(done.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    const { rows } = await getPool().query('SELECT id FROM users WHERE email = $1', [NEW]);
    expect(rows).toHaveLength(1);
  });
});

describe('abuse', () => {
  it('takes the code only from the account and browser that asked, for the address it went to', async () => {
    const ben = await loadUser(await createTestUser('ben'));
    const benToken = (await createSession(ben.id, { now: NOW })).token;
    const other = (await createSession(asha.id, { now: NOW })).token;
    await ask();
    const code = codeIn(notices.at(-1));
    await expect(change(code, { user: ben, token: benToken })).rejects.toThrow(TAKEN_OR_WRONG);
    await expect(change(code, { token: other })).rejects.toThrow(TAKEN_OR_WRONG);
    await expect(change(code, { newEmail: 'third@example.test' })).rejects.toThrow(TAKEN_OR_WRONG);
    expect(await emailOf()).toBe(asha.email);
  });

  it('is not a sign-in code, nor is a sign-in code one of these', async () => {
    await ask();
    const code = codeIn(notices.at(-1));
    const { requestToken } = await requestSignInCode(
      { email: NEW, accountKind: 'candidate', ip: null },
      { now: NOW },
    );
    const signIn = codeIn(notices.at(-1));
    await expect(
      verifySignInCode({ email: NEW, code, requestToken }, { now: NOW }),
    ).rejects.toThrow();
    await expect(
      verifySignInCode({ email: NEW, code, requestToken: session }, { now: NOW }),
    ).rejects.toThrow();
    await expect(change(signIn)).rejects.toThrow(TAKEN_OR_WRONG);
  });

  it('works once, for ten minutes, and only the newest one', async () => {
    await ask();
    const first = codeIn(notices.at(-1));
    await ask();
    const second = codeIn(notices.at(-1));
    await expect(change(first)).rejects.toThrow(TAKEN_OR_WRONG);
    await expect(change(second, { now: later(11 * 60_000) })).rejects.toThrow(TAKEN_OR_WRONG);
    const { sessionToken } = await change(second);
    await expect(change(second, { token: sessionToken })).rejects.toThrow();
  });

  it('stops after five wrong tries, and writes them down', async () => {
    await ask();
    const code = codeIn(notices.at(-1));
    for (let n = 0; n < MAX_CODE_ATTEMPTS; n += 1)
      await expect(change(wrongFor(code))).rejects.toThrow(TAKEN_OR_WRONG);
    await expect(change(code)).rejects.toThrow(TAKEN_OR_WRONG);
    expect(await emailOf()).toBe(asha.email);
    expect((await actions()).map((row) => row.action)).toEqual(
      Array.from({ length: MAX_CODE_ATTEMPTS }, () => 'account.email_code_wrong'),
    );
  });

  it('allows one try a code once the address has been guessed at', async () => {
    await getPool().query(
      `INSERT INTO login_codes (email, code_hash, account_kind, attempt_count, expires_at, created_at)
       SELECT $1, repeat('0', 64), 'candidate', 5, $2, $2 FROM generate_series(1, $3)`,
      [NEW, later(-RATE_WINDOW_MS - 1000), MAX_FAILURES_PER_EMAIL / 5],
    );
    await ask();
    const code = codeIn(notices.at(-1));
    await expect(change(wrongFor(code))).rejects.toThrow(TAKEN_OR_WRONG);
    await expect(change(code)).rejects.toThrow(TAKEN_OR_WRONG);
  });

  it('sends one account only so many codes, whoever they go to', async () => {
    for (let n = 0; n < MAX_CHANGES_ASKED; n += 1) await ask(`person${n}@example.test`);
    await expect(ask('onemore@example.test')).rejects.toThrow(/Too many/);
    expect(notices).toHaveLength(MAX_CHANGES_ASKED);
    await ask('onemore@example.test', { now: later(RATE_WINDOW_MS + 1000) });
  });

  it('holds when they are asked for all at once', async () => {
    const done = await Promise.allSettled(
      Array.from({ length: MAX_CHANGES_ASKED + 4 }, (_, n) => ask(`person${n}@example.test`)),
    );
    expect(done.filter(({ status }) => status === 'fulfilled')).toHaveLength(MAX_CHANGES_ASKED);
  });

  it('shares the allowance of an address with sign-in, so neither is a way round the other', async () => {
    const ip = '203.0.113.9';
    for (let n = 0; n < MAX_CODES_PER_EMAIL_PER_ADDRESS; n += 1)
      await requestSignInCode({ email: NEW, accountKind: 'candidate', ip }, { now: NOW });
    await expect(ask(NEW, { ip })).rejects.toThrow(/Too many/);
  });

  it('does nothing for an account closed in the meantime', async () => {
    await ask();
    const code = codeIn(notices.at(-1));
    await getPool().query('UPDATE users SET deleted_at = now() WHERE id = $1', [asha.id]);
    await expect(change(code)).rejects.toThrow();
    expect(await emailOf()).toBe(asha.email);
  });
});
