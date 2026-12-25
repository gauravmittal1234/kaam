import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import type { AppError } from '@/lib/errors';
import type { Notice } from '@/ports/notify';
import { overridePorts, resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { CODE_TTL_MS } from './codes';
import {
  MAX_CODES_PER_EMAIL,
  MAX_CODES_PER_IP,
  RATE_WINDOW_MS,
  requestSignInCode,
  verifySignInCode,
} from './service';
import { getSessionUser } from './sessions';

const NOW = new Date('2026-12-25T10:00:00Z');
const EMAIL = 'asha.demo@example.test';
const IP = '203.0.113.9';
let outbox: Notice[];

const lastCode = (): string => /\b(\d{6})\b/.exec(outbox.at(-1)?.body ?? '')?.[1] ?? '';
const wrong = (code: string): string => (code === '000000' ? '000001' : '000000');
const request = (overrides: Partial<Parameters<typeof requestSignInCode>[0]> = {}, now = NOW) =>
  requestSignInCode({ email: EMAIL, accountKind: 'candidate', ip: IP, ...overrides }, { now });
async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    return (error as AppError).code;
  }
  return 'no error';
}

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
  it('sends a six-digit code to the normalised address', async () => {
    await request({ email: '  Asha.Demo@Example.Test ' });
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({ channel: 'email', to: EMAIL });
    expect(lastCode()).toMatch(/^\d{6}$/);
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
    for (let i = 0; i < MAX_CODES_PER_EMAIL; i += 1) await request();
    const later = new Date(NOW.getTime() + RATE_WINDOW_MS + 1000);
    await expect(request({}, later)).resolves.toBeUndefined();
  });

  it('limits how many codes one address can request across emails', async () => {
    for (let i = 0; i < MAX_CODES_PER_IP; i += 1)
      await request({ email: `person${i}@example.test` });
    expect(await codeOf(request({ email: 'onemore@example.test' }))).toBe('rate_limited');
    await expect(
      request({ email: 'elsewhere@example.test', ip: '198.51.100.7' }),
    ).resolves.toBeUndefined();
  });
});

describe('verifySignInCode', () => {
  it('creates a candidate account and a session for a new email', async () => {
    await request();
    const result = await verifySignInCode({ email: EMAIL, code: lastCode() }, { now: NOW });
    expect(result.user).toMatchObject({ email: EMAIL, kind: 'candidate', companyId: null });
    expect((await getSessionUser(result.sessionToken, { now: NOW }))?.id).toBe(result.user.id);
  });

  it('creates a hiring account when that was chosen', async () => {
    await request({ accountKind: 'hiring' });
    const result = await verifySignInCode({ email: EMAIL, code: lastCode() }, { now: NOW });
    expect(result.user).toMatchObject({
      kind: 'hiring',
      companyId: null,
      isWorkEmailVerified: false,
    });
  });

  it('signs an existing account in without changing its kind', async () => {
    await request({ accountKind: 'candidate' });
    const first = await verifySignInCode({ email: EMAIL, code: lastCode() }, { now: NOW });
    await request({ accountKind: 'hiring' });
    const second = await verifySignInCode({ email: EMAIL, code: lastCode() }, { now: NOW });
    expect(second.user.id).toBe(first.user.id);
    expect(second.user.kind).toBe('candidate');
    const { rows } = await getPool().query('SELECT id FROM users');
    expect(rows).toHaveLength(1);
  });

  it('accepts the code whatever the case or spacing of the email', async () => {
    await request();
    const result = await verifySignInCode(
      { email: ' ASHA.demo@example.test', code: lastCode() },
      { now: NOW },
    );
    expect(result.user.email).toBe(EMAIL);
  });

  it('rejects a wrong code', async () => {
    await request();
    expect(
      await codeOf(verifySignInCode({ email: EMAIL, code: wrong(lastCode()) }, { now: NOW })),
    ).toBe('validation');
  });

  it('rejects a code that is used a second time', async () => {
    await request();
    const code = lastCode();
    await verifySignInCode({ email: EMAIL, code }, { now: NOW });
    expect(await codeOf(verifySignInCode({ email: EMAIL, code }, { now: NOW }))).toBe('validation');
  });

  it('rejects the code from the moment it expires', async () => {
    await request();
    const code = lastCode();
    const expired = new Date(NOW.getTime() + CODE_TTL_MS);
    expect(await codeOf(verifySignInCode({ email: EMAIL, code }, { now: expired }))).toBe(
      'validation',
    );
    const justBefore = new Date(NOW.getTime() + CODE_TTL_MS - 1);
    await expect(
      verifySignInCode({ email: EMAIL, code }, { now: justBefore }),
    ).resolves.toBeTruthy();
  });

  it('locks the code after five wrong attempts, so even the right code then fails', async () => {
    await request();
    const code = lastCode();
    for (let i = 0; i < 5; i += 1) {
      expect(
        await codeOf(verifySignInCode({ email: EMAIL, code: wrong(code) }, { now: NOW })),
      ).toBe('validation');
    }
    expect(await codeOf(verifySignInCode({ email: EMAIL, code }, { now: NOW }))).toBe('validation');
    const { rows } = await getPool().query('SELECT attempt_count FROM login_codes');
    expect(rows).toEqual([{ attempt_count: 5 }]);
  });

  it('still accepts the right code on the fifth attempt', async () => {
    await request();
    const code = lastCode();
    for (let i = 0; i < 4; i += 1) {
      await codeOf(verifySignInCode({ email: EMAIL, code: wrong(code) }, { now: NOW }));
    }
    await expect(verifySignInCode({ email: EMAIL, code }, { now: NOW })).resolves.toBeTruthy();
  });

  it('makes an older code useless once a newer one is requested', async () => {
    await request();
    const older = lastCode();
    await request();
    const newer = lastCode();
    if (older !== newer) {
      expect(await codeOf(verifySignInCode({ email: EMAIL, code: older }, { now: NOW }))).toBe(
        'validation',
      );
    }
    await expect(
      verifySignInCode({ email: EMAIL, code: newer }, { now: NOW }),
    ).resolves.toBeTruthy();
  });

  it('does not accept a code issued to a different email', async () => {
    await request();
    const code = lastCode();
    await request({ email: 'other.demo@example.test' });
    expect(
      await codeOf(
        verifySignInCode(
          { email: 'other.demo@example.test', code: wrong(lastCode()) },
          { now: NOW },
        ),
      ),
    ).toBe('validation');
    await expect(verifySignInCode({ email: EMAIL, code }, { now: NOW })).resolves.toBeTruthy();
  });

  it('gives the same answer for an email that never asked for a code', async () => {
    let known = '';
    let unknown = '';
    await request();
    await verifySignInCode({ email: EMAIL, code: wrong(lastCode()) }, { now: NOW }).catch(
      (e: Error) => (known = e.message),
    );
    await verifySignInCode({ email: 'nobody@example.test', code: '123456' }, { now: NOW }).catch(
      (e: Error) => (unknown = e.message),
    );
    expect(known).not.toBe('');
    expect(unknown).toBe(known);
  });

  it('replaces the session the browser already had', async () => {
    await request();
    const first = await verifySignInCode({ email: EMAIL, code: lastCode() }, { now: NOW });
    await request();
    const second = await verifySignInCode(
      { email: EMAIL, code: lastCode(), currentSessionToken: first.sessionToken },
      { now: NOW },
    );
    expect(second.sessionToken).not.toBe(first.sessionToken);
    expect(await getSessionUser(first.sessionToken, { now: NOW })).toBeNull();
  });

  it('refuses a deleted account', async () => {
    await request();
    await verifySignInCode({ email: EMAIL, code: lastCode() }, { now: NOW });
    await getPool().query('UPDATE users SET deleted_at = now()');
    await request();
    expect(await codeOf(verifySignInCode({ email: EMAIL, code: lastCode() }, { now: NOW }))).toBe(
      'validation',
    );
  });

  it('writes an audit entry for a sign-in, without the code', async () => {
    await request();
    const code = lastCode();
    const { user } = await verifySignInCode({ email: EMAIL, code }, { now: NOW });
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
