import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { toPublicError, type AppError } from '@/lib/errors';
import { NoticeInDoubt, type Notice } from '@/ports/notify';
import { overridePorts, resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { CODE_TTL_MS } from './codes';
import {
  FAILURE_WINDOW_MS,
  MAX_CODES_PER_EMAIL,
  MAX_CODES_PER_EMAIL_PER_ADDRESS,
  MAX_CODES_PER_IP,
  MAX_CODES_PER_KNOWN_DEVICE,
  MAX_FAILURES_PER_EMAIL,
  RATE_WINDOW_MS,
  requestSignInCode,
  verifySignInCode,
} from './service';
import { getSessionUser } from './sessions';

const NOW = new Date('2026-12-25T10:00:00Z');
const EMAIL = 'asha.demo@example.test';
const IP = '203.0.113.9';
let outbox: Notice[];
/** The browser token returned by the most recent request, as the cookie would hold it. */
let token = '';

const lastCode = (): string =>
  /\b(\d{4}) (\d{4})\b/
    .exec(outbox.at(-1)?.body ?? '')
    ?.slice(1)
    .join('') ?? '';
const wrong = (code: string): string => (code === '00000000' ? '00000001' : '00000000');
const request = async (
  overrides: Partial<Parameters<typeof requestSignInCode>[0]> = {},
  now = NOW,
) => {
  const result = await requestSignInCode(
    { email: EMAIL, accountKind: 'candidate', ip: IP, ...overrides },
    { now },
  );
  token = result.requestToken;
  return result;
};
/** Verify from the browser that made the most recent request, unless told otherwise. */
const verify = (
  code: string,
  overrides: Partial<Parameters<typeof verifySignInCode>[0]> = {},
  now = NOW,
) =>
  verifySignInCode({ email: EMAIL, code, requestToken: token, ...overrides }, { now }).then(
    (result) => {
      if (result.kind !== 'account') throw new Error('A staff session was started.');
      return result;
    },
  );
async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    return (error as AppError).code;
  }
  return 'no error';
}
const minutes = (n: number) => new Date(NOW.getTime() + n * 60_000);

beforeEach(async () => {
  await resetDatabase();
  outbox = [];
  overridePorts({ notify: { send: async (notice) => void outbox.push(notice) } });
});
afterAll(async () => {
  resetPorts();
  await closeDb();
});

describe('requestSignInCode', () => {
  it('sends an eight-digit code, in two groups of four, to the normalised address', async () => {
    await request({ email: '  Asha.Demo@Example.Test ' });
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({ channel: 'email', to: EMAIL });
    expect(lastCode()).toMatch(/^\d{8}$/);
  });

  it('says so in a clear sentence when the email service refuses', async () => {
    overridePorts({
      notify: { send: () => Promise.reject(new Error('Resend answered with status 429.')) },
    });
    const refusal = await request().catch((error: AppError) => error);
    expect(refusal).toMatchObject({ code: 'conflict' });
    expect(toPublicError(refusal).message).toMatch(/could not send the code just now.*try again/s);
  });

  it('goes on to the code when nobody knows whether the email went', async () => {
    overridePorts({
      notify: {
        send: async (notice) => {
          outbox.push(notice);
          throw new NoticeInDoubt('Resend did not answer.');
        },
      },
    });
    expect(await request()).toMatchObject({ isInDoubt: true });
    expect((await verify(lastCode())).user.email).toBe(EMAIL);
  });

  it('stores a hash, never the code, and a ten-minute expiry', async () => {
    await request();
    const { rows } = await getPool().query<{
      code_hash: string;
      expires_at: Date;
      ip_hash: string;
    }>('SELECT code_hash, expires_at, ip_hash FROM login_codes');
    expect(rows).toHaveLength(1);
    expect(rows[0]?.code_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0]?.code_hash).not.toContain(lastCode());
    expect(rows[0]?.ip_hash).not.toContain('203');
    expect(rows[0]?.expires_at).toEqual(new Date(NOW.getTime() + CODE_TTL_MS));
  });

  it('does not create an account until the code is verified', async () => {
    await request();
    const { rows } = await getPool().query('SELECT id FROM users');
    expect(rows).toHaveLength(0);
  });

  it('rejects something that is not an email address', async () => {
    expect(await codeOf(request({ email: 'not-an-email' }))).toBe('validation');
    expect(outbox).toHaveLength(0);
  });

  it('limits how many codes one email can request in the window', async () => {
    for (let i = 0; i < MAX_CODES_PER_EMAIL; i += 1) await request({ ip: `198.51.100.${i}` });
    expect(await codeOf(request({ ip: '198.51.100.99' }))).toBe('rate_limited');
    expect(outbox).toHaveLength(MAX_CODES_PER_EMAIL);
  });

  it('lets the email request again once the window has passed', async () => {
    for (let i = 0; i < MAX_CODES_PER_EMAIL; i += 1) await request({ ip: `198.51.100.${i}` });
    const later = new Date(NOW.getTime() + RATE_WINDOW_MS + 1000);
    await expect(request({}, later)).resolves.toBeTruthy();
  });

  it('limits how many codes one address can request across emails', async () => {
    for (let i = 0; i < MAX_CODES_PER_IP; i += 1)
      await request({ email: `person${i}@example.test` });
    expect(await codeOf(request({ email: 'onemore@example.test' }))).toBe('rate_limited');
    await expect(
      request({ email: 'elsewhere@example.test', ip: '198.51.100.7' }),
    ).resolves.toBeTruthy();
  });

  it('stops one address from using up an email\u2019s whole allowance', async () => {
    for (let i = 0; i < MAX_CODES_PER_EMAIL_PER_ADDRESS; i += 1) await request();
    expect(await codeOf(request())).toBe('rate_limited');
    // Someone else, somewhere else, can still ask for a code for that email.
    await expect(request({ ip: '198.51.100.7' })).resolves.toBeTruthy();
  });

  it('applies no shared limit to callers whose address is not known', async () => {
    for (let i = 0; i < MAX_CODES_PER_IP + 5; i += 1) {
      await request({ email: `person${i}@example.test`, ip: null });
    }
    expect(outbox).toHaveLength(MAX_CODES_PER_IP + 5);
    const { rows } = await getPool().query('SELECT DISTINCT ip_hash FROM login_codes');
    expect(rows).toEqual([{ ip_hash: null }]);
  });

  it('holds the limit when many requests for one email arrive at the same moment', async () => {
    const results = await Promise.all(
      Array.from({ length: 12 }, (_, i) => codeOf(request({ ip: `198.51.100.${i}` }))),
    );
    expect(results.filter((result) => result === 'no error')).toHaveLength(MAX_CODES_PER_EMAIL);
    expect(outbox).toHaveLength(MAX_CODES_PER_EMAIL);
  });

  it('holds the per-address limit when requests for many emails arrive together', async () => {
    const results = await Promise.all(
      Array.from({ length: MAX_CODES_PER_IP + 6 }, (_, i) =>
        codeOf(request({ email: `person${i}@example.test` })),
      ),
    );
    expect(results.filter((result) => result === 'no error')).toHaveLength(MAX_CODES_PER_IP);
  });
});

describe('a stranger who knows the email', () => {
  const STRANGER_IP = '198.51.100.50';

  it('cannot cancel the owner\u2019s code by asking for another', async () => {
    const mine = await request();
    const code = lastCode();
    await request({ ip: STRANGER_IP });
    await expect(verify(code, { requestToken: mine.requestToken })).resolves.toBeTruthy();
  });

  it('cannot use up the tries on the owner\u2019s code', async () => {
    const mine = await request();
    const code = lastCode();
    const theirs = await request({ ip: STRANGER_IP });
    for (let i = 0; i < 8; i += 1) {
      await codeOf(verify(wrong(code), { requestToken: theirs.requestToken }));
      await codeOf(verify(wrong(code), { requestToken: undefined }));
      await codeOf(verify(wrong(code), { requestToken: 'made-up-token' }));
    }
    await expect(verify(code, { requestToken: mine.requestToken })).resolves.toBeTruthy();
  });

  it('cannot sign in with the owner\u2019s code from another browser', async () => {
    await request();
    const code = lastCode();
    expect(await codeOf(verify(code, { requestToken: undefined }))).toBe('validation');
    expect(await codeOf(verify(code, { requestToken: 'made-up-token' }))).toBe('validation');
    const { rows } = await getPool().query('SELECT id FROM sessions');
    expect(rows).toHaveLength(0);
  });

  it('cannot lock the owner out by guessing: past the daily cap the owner still gets in first try', async () => {
    // Twelve wrong guesses across three of the stranger's own codes.
    for (let round = 0; round < 3; round += 1) {
      await request({ ip: `198.51.100.${60 + round}` }, minutes(round * 20));
      for (let i = 0; i < 4; i += 1) {
        await codeOf(verify(wrong(lastCode()), {}, minutes(round * 20)));
      }
    }
    await request({}, minutes(60));
    await expect(verify(lastCode(), {}, minutes(60))).resolves.toBeTruthy();
  });

  it('cannot use up the allowance of a browser that has signed in as the owner before', async () => {
    await request();
    const { deviceToken } = await verify(lastCode());
    const soon = minutes(1);
    for (let i = 0; i < MAX_CODES_PER_EMAIL; i += 1) {
      await codeOf(request({ ip: `198.51.100.${70 + i}` }, soon));
    }
    expect(await codeOf(request({ ip: '198.51.100.99' }, soon))).toBe('rate_limited');
    await expect(request({ deviceToken }, soon)).resolves.toBeTruthy();
    // The token is tied to the email: it buys nothing for another one, or if made up.
    expect(await codeOf(request({ deviceToken: 'made-up' }, soon))).toBe('rate_limited');
  });

  it('gives a known browser its own, also limited, allowance', async () => {
    await request();
    const { deviceToken } = await verify(lastCode());
    for (let i = 0; i < MAX_CODES_PER_KNOWN_DEVICE; i += 1) {
      await request({ deviceToken }, minutes(1));
    }
    expect(await codeOf(request({ deviceToken }, minutes(1)))).toBe('rate_limited');
  });
});

describe('guessing a code', () => {
  it('after ten wrong guesses in a day, allows one try per code for the rest of the window', async () => {
    for (let round = 0; round < 2; round += 1) {
      await request({}, minutes(round * 20));
      for (let i = 0; i < 5; i += 1)
        await codeOf(verify(wrong(lastCode()), {}, minutes(round * 20)));
    }
    expect(MAX_FAILURES_PER_EMAIL).toBe(10);
    // A fresh code now allows a single try.
    await request({}, minutes(40));
    const code = lastCode();
    expect(await codeOf(verify(wrong(code), {}, minutes(40)))).toBe('validation');
    expect(await codeOf(verify(code, {}, minutes(40)))).toBe('validation');
    const audit = await getPool().query(
      "SELECT count(*)::int AS n FROM audit_logs WHERE action = 'sign_in.email_guarded'",
    );
    expect(audit.rows[0]).toEqual({ n: 1 });
  });

  it('goes back to five tries per code once the wrong guesses are a day old', async () => {
    for (let round = 0; round < 2; round += 1) {
      await request({}, minutes(round * 20));
      for (let i = 0; i < 5; i += 1)
        await codeOf(verify(wrong(lastCode()), {}, minutes(round * 20)));
    }
    const nextDay = new Date(NOW.getTime() + FAILURE_WINDOW_MS + 30 * 60_000);
    await request({}, nextDay);
    const code = lastCode();
    expect(await codeOf(verify(wrong(code), {}, nextDay))).toBe('validation');
    await expect(verify(code, {}, nextDay)).resolves.toBeTruthy();
  });

  it('counts wrong guesses exactly when many arrive at the same moment', async () => {
    await request();
    const code = lastCode();
    await Promise.all(Array.from({ length: 12 }, () => codeOf(verify(wrong(code)))));
    const { rows } = await getPool().query('SELECT attempt_count FROM login_codes');
    expect(rows).toEqual([{ attempt_count: 5 }]);
    expect(await codeOf(verify(code))).toBe('validation');
  });

  it('signs in once when the right code is submitted many times at the same moment', async () => {
    await request();
    const code = lastCode();
    const results = await Promise.all(Array.from({ length: 8 }, () => codeOf(verify(code))));
    expect(results.filter((result) => result === 'no error')).toHaveLength(1);
    const { rows } = await getPool().query('SELECT id FROM sessions');
    expect(rows).toHaveLength(1);
  });
});

describe('verifySignInCode', () => {
  it('creates a candidate account and a session for a new email', async () => {
    await request();
    const result = await verify(lastCode());
    expect(result.user).toMatchObject({ email: EMAIL, kind: 'candidate', companyId: null });
    expect((await getSessionUser(result.sessionToken, { now: NOW }))?.id).toBe(result.user.id);
  });

  it('creates a hiring account when that was chosen', async () => {
    await request({ accountKind: 'hiring' });
    const result = await verify(lastCode());
    expect(result.user).toMatchObject({
      kind: 'hiring',
      companyId: null,
      isWorkEmailVerified: false,
    });
  });

  it('signs an existing account in without changing its kind', async () => {
    await request({ accountKind: 'candidate' });
    const first = await verify(lastCode());
    await request({ accountKind: 'hiring' });
    const second = await verify(lastCode());
    expect(second.user.id).toBe(first.user.id);
    expect(second.user.kind).toBe('candidate');
    const { rows } = await getPool().query('SELECT id FROM users');
    expect(rows).toHaveLength(1);
  });

  it('accepts the code whatever the case or spacing of the email', async () => {
    await request();
    const result = await verify(lastCode(), { email: ' ASHA.demo@example.test' });
    expect(result.user.email).toBe(EMAIL);
  });

  it('rejects a wrong code', async () => {
    await request();
    expect(await codeOf(verify(wrong(lastCode())))).toBe('validation');
  });

  it('rejects a code that is used a second time', async () => {
    await request();
    const code = lastCode();
    await verify(code);
    expect(await codeOf(verify(code))).toBe('validation');
  });

  it('rejects the code from the moment it expires', async () => {
    await request();
    const code = lastCode();
    const expired = new Date(NOW.getTime() + CODE_TTL_MS);
    expect(await codeOf(verify(code, {}, expired))).toBe('validation');
    const justBefore = new Date(NOW.getTime() + CODE_TTL_MS - 1);
    await expect(verify(code, {}, justBefore)).resolves.toBeTruthy();
  });

  it('locks the code after five wrong attempts, so even the right code then fails', async () => {
    await request();
    const code = lastCode();
    for (let i = 0; i < 5; i += 1) {
      expect(await codeOf(verify(wrong(code)))).toBe('validation');
    }
    expect(await codeOf(verify(code))).toBe('validation');
    const { rows } = await getPool().query('SELECT attempt_count FROM login_codes');
    expect(rows).toEqual([{ attempt_count: 5 }]);
  });

  it('still accepts the right code on the fifth attempt', async () => {
    await request();
    const code = lastCode();
    for (let i = 0; i < 4; i += 1) {
      await codeOf(verify(wrong(code)));
    }
    await expect(verify(code)).resolves.toBeTruthy();
  });

  it('makes an older code useless once the same browser asks for a newer one', async () => {
    const first = await request();
    const older = lastCode();
    await request({ requestToken: first.requestToken });
    const newer = lastCode();
    expect(await codeOf(verify(older, { requestToken: first.requestToken }))).toBe('validation');
    if (older !== newer) expect(await codeOf(verify(older))).toBe('validation');
    await expect(verify(newer)).resolves.toBeTruthy();
  });

  it('does not accept a code issued to a different email', async () => {
    const mine = await request();
    const code = lastCode();
    await request({ email: 'other.demo@example.test' });
    expect(await codeOf(verify(code, { email: 'other.demo@example.test' }))).toBe('validation');
    await expect(verify(code, { requestToken: mine.requestToken })).resolves.toBeTruthy();
  });

  it('gives the same answer for an email that never asked for a code', async () => {
    let known = '';
    let unknown = '';
    await request();
    await verify(wrong(lastCode())).catch((e: Error) => (known = e.message));
    await verify('12345678', { email: 'nobody@example.test' }).catch(
      (e: Error) => (unknown = e.message),
    );
    expect(known).not.toBe('');
    expect(unknown).toBe(known);
  });

  it('replaces the session the browser already had', async () => {
    await request();
    const first = await verify(lastCode());
    await request();
    const second = await verify(lastCode(), { currentSessionToken: first.sessionToken });
    expect(second.sessionToken).not.toBe(first.sessionToken);
    expect(await getSessionUser(first.sessionToken, { now: NOW })).toBeNull();
  });

  it('refuses a deleted account', async () => {
    await request();
    await verify(lastCode());
    await getPool().query('UPDATE users SET deleted_at = now()');
    await request();
    expect(await codeOf(verify(lastCode()))).toBe('validation');
  });

  it('writes an audit entry for a sign-in, without the code', async () => {
    await request();
    const code = lastCode();
    const { user } = await verify(code);
    const { rows } = await getPool().query<{
      action: string;
      actor_user_id: number;
      detail: unknown;
    }>("SELECT action, actor_user_id, detail FROM audit_logs WHERE action = 'session.created'");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.actor_user_id).toBe(user.id);
    expect(JSON.stringify(rows[0]?.detail)).not.toContain(code);
  });
});
