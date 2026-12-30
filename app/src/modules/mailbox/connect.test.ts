import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createSession } from '@/lib/auth/sessions';
import { resetConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import { resetDatabase } from '@/test/db';
import { READ_SCOPE, SEND_SCOPE, type FakeGoogle } from '@/test/fake-google';
import { connectMailbox, useFakeGoogle } from '@/test/google';
import { createTestUser } from '@/test/users';
import { mailState } from '@/modules/outreach';
import { NOTE_TEXT } from './notes';
import { finishConnect, getMailbox, mayConnectGmail, safeReturnPath, startConnect } from './index';

const ASHA = 'asha.fictional@gmail.example';
const OTHER = 'asha.other@gmail.example';
const MINUTE = 60_000;
let google: FakeGoogle;
let stop: () => Promise<void>;
let asha: number;
let ravi: number;
let session: string;

beforeEach(async () => {
  await resetDatabase();
  ({ google, stop } = await useFakeGoogle());
  asha = await createTestUser('asha');
  ravi = await createTestUser('ravi');
  session = (await createSession(asha)).token;
});
afterEach(() => stop());
afterAll(() => closeDb());

const start = (returnTo = '/pitches/12') =>
  startConnect({ userId: asha, sessionToken: session, returnTo });
const finish = (
  browserToken: string | undefined,
  query: Record<string, string>,
  who: { userId?: number; sessionToken?: string; now?: Date } = {},
) => finishConnect({ userId: asha, sessionToken: session, browserToken, query, ...who });

describe('who may connect', () => {
  const only = (addresses: string) => {
    process.env.GMAIL_TESTERS = addresses;
    resetConfig();
  };
  afterEach(() => {
    delete process.env.GMAIL_TESTERS;
    resetConfig();
  });

  it('offers it to the listed people only; the others send from their own email', async () => {
    const [asked] = (await getPool().query('SELECT email FROM users WHERE id = $1', [asha])).rows;
    only(asked.email.toUpperCase());
    expect(await mayConnectGmail(asha)).toBe(true);
    expect(await mayConnectGmail(ravi)).toBe(false);
    expect((await mailState(asha)).state).toBe('not_connected');
    expect((await mailState(ravi)).state).toBe('off');
    const token = (await createSession(ravi)).token;
    await expect(
      startConnect({ userId: ravi, sessionToken: token, returnTo: '/preferences' }),
    ).rejects.toThrow('not open to you yet');
  });

  it('leaves a mailbox that is connected as it is', async () => {
    await connectMailbox(google, asha, ASHA);
    only('somebody.else@example.test');
    expect(await mailState(asha)).toEqual({ state: 'ready', address: ASHA });
  });
});

describe('connecting a mailbox', () => {
  it('connects, remembers the address, and goes back to where it was started', async () => {
    const { url, browserToken } = await start();
    const result = await finish(
      browserToken,
      google.approve(url, { address: 'Asha.Fictional@Gmail.example' }),
    );
    expect(result).toEqual({ outcome: 'connected', returnTo: '/pitches/12' });
    expect(await getMailbox(asha)).toMatchObject({ address: ASHA, status: 'connected' });
    expect(await getMailbox(ravi)).toBeNull();
  });

  it('keeps no token, state or verifier in readable form', async () => {
    const { url, browserToken } = await start();
    await finish(browserToken, google.approve(url, { address: ASHA }));
    const state = new URL(url).searchParams.get('state')!;
    const { rows } = await getPool().query(
      `SELECT (SELECT json_agg(m) FROM mailboxes m)::text || (SELECT json_agg(a) FROM mailbox_connect_attempts a)::text
              || (SELECT json_agg(l) FROM audit_logs l)::text AS everything`,
    );
    for (const secret of [...google.secrets, state, browserToken]) {
      expect(rows[0].everything).not.toContain(secret);
    }
    expect(url).not.toContain(browserToken);
  });

  it('refuses another person’s callback, and leaves the attempt for its owner', async () => {
    const { url, browserToken } = await start();
    const query = google.approve(url, { address: ASHA });
    const raviSession = (await createSession(ravi)).token;
    // The other person even has the cookie: it is still not their attempt.
    expect(await finish(browserToken, query, { userId: ravi, sessionToken: raviSession })).toEqual({
      outcome: 'expired',
      returnTo: null,
    });
    expect(await getMailbox(ravi)).toBeNull();
    expect((await finish(browserToken, query)).outcome).toBe('connected');
  });

  it('refuses a mailbox planted by someone else (login CSRF)', async () => {
    // Ravi starts, approves with their own Google account, and gets Asha's browser to open the
    // address Google sent back.
    const raviSession = (await createSession(ravi)).token;
    const planted = await startConnect({
      userId: ravi,
      sessionToken: raviSession,
      returnTo: '/preferences',
    });
    const query = google.approve(planted.url, { address: 'ravi.fictional@gmail.example' });
    expect((await finish(undefined, query)).outcome).toBe('expired');
    // Even with Asha's own state and cookie, a code made for another attempt does not fit (PKCE).
    const own = await start();
    const mixed = { ...query, state: new URL(own.url).searchParams.get('state')! };
    expect((await finish(own.browserToken, mixed)).outcome).toBe('expired');
    expect(await getMailbox(asha)).toBeNull();
  });

  it('refuses another session of the same person', async () => {
    const { url, browserToken } = await start();
    const second = (await createSession(asha)).token;
    const query = google.approve(url, { address: ASHA });
    expect((await finish(browserToken, query, { sessionToken: second })).outcome).toBe('expired');
  });

  it('accepts a state once, also when two answers arrive together', async () => {
    const { url, browserToken } = await start();
    const query = google.approve(url, { address: ASHA });
    const outcomes = await Promise.all([1, 2, 3].map(() => finish(browserToken, query)));
    expect(outcomes.map((item) => item.outcome).sort()).toEqual([
      'connected',
      'expired',
      'expired',
    ]);
    expect(google.count('POST /token')).toBe(1);
  });

  it('refuses a missing or different browser cookie, and burns the attempt', async () => {
    for (const cookie of [undefined, 'x'.repeat(43), '']) {
      const { url, browserToken } = await start();
      const query = google.approve(url, { address: ASHA });
      expect((await finish(cookie, query)).outcome).toBe('expired');
      expect((await finish(browserToken, query)).outcome).toBe('expired');
    }
    expect(google.count('POST /token')).toBe(0);
    expect(await getMailbox(asha)).toBeNull();
  });

  it('refuses an answer after ten minutes, and one with no state', async () => {
    const { url, browserToken } = await start();
    const query = google.approve(url, { address: ASHA });
    const late = new Date(Date.now() + 11 * MINUTE);
    expect((await finish(browserToken, query, { now: late })).outcome).toBe('expired');
    expect(await finish(browserToken, { code: 'x' })).toEqual({
      outcome: 'expired',
      returnTo: null,
    });
    expect((await finish(browserToken, { state: '', code: 'x' })).outcome).toBe('expired');
  });

  it('says so when the person cancelled at Google, and the state is spent', async () => {
    const { url, browserToken } = await start();
    expect(await finish(browserToken, google.approve(url, 'cancel'))).toEqual({
      outcome: 'cancelled',
      returnTo: '/pitches/12',
    });
    expect((await finish(browserToken, google.approve(url, { address: ASHA }))).outcome).toBe(
      'expired',
    );
  });

  it.each([
    [[READ_SCOPE], 'missing_send'],
    [[SEND_SCOPE], 'missing_read'],
    [['openid'], 'missing_both'],
  ])('stores nothing when only %j was granted', async (scopes, outcome) => {
    const { url, browserToken } = await start();
    const result = await finish(browserToken, google.approve(url, { address: ASHA, scopes }));
    expect(result.outcome).toBe(outcome);
    expect(await getMailbox(asha)).toBeNull();
  });

  describe('access that will not be used', () => {
    it('is given back when the box for sending was not ticked', async () => {
      expect((await connectMailbox(google, asha, ASHA, { scopes: [READ_SCOPE] })).outcome).toBe(
        'missing_send',
      );
      expect(google.hasAccess(ASHA)).toBe(false);
    });

    it.each(['asha', 'ravi'])(
      'is not given back when it is the live mailbox of %s: that would end it',
      async (whose) => {
        await connectMailbox(google, whose === 'asha' ? asha : ravi, ASHA);
        expect((await connectMailbox(google, asha, ASHA, { scopes: [READ_SCOPE] })).outcome).toBe(
          'missing_send',
        );
        expect(google.hasAccess(ASHA)).toBe(true);
      },
    );

    it('says so when it could not be given back', async () => {
      google.failNext(/revoke/, 503);
      expect((await connectMailbox(google, asha, ASHA, { scopes: [READ_SCOPE] })).outcome).toBe(
        'missing_send_kept',
      );
      // Without the address nobody can tell whose connection it would end.
      google.failNext(/profile/, 503);
      expect((await connectMailbox(google, asha, ASHA, { scopes: [READ_SCOPE] })).outcome).toBe(
        'missing_send_kept',
      );
      await connectMailbox(google, asha, OTHER);
      google.failNext(/revoke/, 503);
      expect((await connectMailbox(google, asha, ASHA)).outcome).toBe('other_address_kept');
    });

    it('the screen never says that nothing is left at Google when something may be', () => {
      for (const note of [
        'missing_send_kept',
        'missing_read',
        'other_address_kept',
        'setup',
        'error',
      ] as const) {
        expect(NOTE_TEXT[note], note).toContain('myaccount.google.com/connections');
      }
    });
  });

  it('keeps a working connection when a second try at Google goes wrong', async () => {
    await connectMailbox(google, asha, ASHA);
    expect((await connectMailbox(google, asha, ASHA, { scopes: [SEND_SCOPE] })).outcome).toBe(
      'missing_read',
    );
    google.failNext(/token/, 503);
    expect((await connectMailbox(google, asha, ASHA)).outcome).toBe('error');
    google.failNext(/profile/, 403, { error: { errors: [{ reason: 'accessNotConfigured' }] } });
    expect((await connectMailbox(google, asha, ASHA)).outcome).toBe('setup');
    expect(await getMailbox(asha)).toMatchObject({ address: ASHA, status: 'connected' });
  });

  it('refuses a different address while one is connected, and gives the new access back', async () => {
    await connectMailbox(google, asha, ASHA);
    expect((await connectMailbox(google, asha, OTHER)).outcome).toBe('other_address');
    expect(await getMailbox(asha)).toMatchObject({ address: ASHA });
    expect(google.hasAccess(OTHER)).toBe(false);
    expect(google.hasAccess(ASHA)).toBe(true);
  });

  it('refuses an address another person has connected, without cutting them off', async () => {
    await connectMailbox(google, ravi, ASHA);
    expect((await connectMailbox(google, asha, ASHA)).outcome).toBe('in_use');
    expect(await getMailbox(asha)).toBeNull();
    expect(google.hasAccess(ASHA)).toBe(true);
    // Nor when the person already has a mailbox of their own.
    await connectMailbox(google, asha, OTHER);
    expect((await connectMailbox(google, asha, ASHA)).outcome).toBe('in_use');
    expect(google.hasAccess(ASHA)).toBe(true);
  });

  it('limits how often one person can start', async () => {
    for (let n = 0; n < 20; n += 1) await start();
    await expect(start()).rejects.toMatchObject({ code: 'rate_limited' });
  });

  it('comes back only to our own screens', async () => {
    for (const good of ['/preferences', '/pitches/12', '/tracker/12', '/messages/12']) {
      expect(safeReturnPath(good)).toBe(good);
    }
    for (const bad of [
      'https://evil.example/pitches/12',
      '//evil.example',
      '/\\evil.example',
      '/pitches/12?next=//evil.example',
      '/pitches/12#x',
      '/pitches/12/../../api',
      '/pitches/12\n',
      '/api/gmail/callback',
      '/pitches/99999999999999999999',
      '',
      null,
      ['/pitches/12'],
    ]) {
      expect(safeReturnPath(bad), String(bad)).toBeNull();
    }
    await expect(start('//evil.example')).rejects.toMatchObject({ code: 'validation' });
  });
});
