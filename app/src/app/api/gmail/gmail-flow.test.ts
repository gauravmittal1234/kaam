import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSession } from '@/lib/auth/sessions';
import { resetConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import { getMailbox } from '@/modules/mailbox';
import { resetDatabase } from '@/test/db';
import { SEND_SCOPE, type FakeGoogle } from '@/test/fake-google';
import { useFakeGoogle } from '@/test/google';
import { createTestUser } from '@/test/users';

/**
 * The way to Google and back through the real action, route and session code. Only the
 * cookie jar, which Next.js provides inside a request, is a stand-in: one jar per browser.
 */
type Jar = Map<string, { value: string; options: Record<string, unknown> }>;
let jar: Jar;
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => jar.get(name),
    set: (name: string, value: string, options: Record<string, unknown>) => {
      if (options.maxAge === 0) jar.delete(name);
      else jar.set(name, { value, options });
    },
  }),
  headers: async () => new Headers(),
}));
// The real logger, scrubbing and all, at its most talkative.
vi.mock('@/lib/logger', async (load) => {
  const real = await load<typeof import('@/lib/logger')>();
  const logger = real.createLogger({ level: 'debug', write: (line) => printed.push(line) });
  return { ...real, getLogger: () => logger };
});
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }));

const { startConnectAction, disconnectMailboxAction } = await import('@/app/actions/mailbox');
const { GET } = await import('./callback/route');

const ASHA = 'asha.fictional@gmail.example';
const COOKIE = 'rolish_gmail';
let google: FakeGoogle;
let stop: () => Promise<void>;
let asha: number;
let ravi: number;
let printed: string[];

async function browserOf(userId: number | null): Promise<Jar> {
  const browser: Jar = new Map();
  if (userId !== null) {
    browser.set('rolish_session', { value: (await createSession(userId)).token, options: {} });
  }
  return browser;
}

beforeEach(async () => {
  await resetDatabase();
  ({ google, stop } = await useFakeGoogle());
  asha = await createTestUser('asha');
  ravi = await createTestUser('ravi');
  jar = await browserOf(asha);
  printed = [];
  for (const stream of [process.stdout, process.stderr]) {
    vi.spyOn(stream, 'write').mockImplementation((text) => {
      printed.push(String(text));
      return true;
    });
  }
});
afterEach(async () => {
  vi.restoreAllMocks();
  await stop();
});
afterAll(() => closeDb());

async function start(returnTo: unknown = '/pitches/123'): Promise<string> {
  const result = await startConnectAction(returnTo);
  if (!result.ok) throw new Error(result.error);
  return result.url;
}
const visit = (query: Record<string, string>) =>
  GET(new Request(`http://localhost:3100/api/gmail/callback?${new URLSearchParams(query)}`));
const goesTo = (response: Response) => response.headers.get('location');

describe('connecting Gmail', () => {
  it('goes to Google and comes back to the same pitch', async () => {
    const query = google.approve(await start(), { address: ASHA });
    expect(jar.get(COOKIE)!.options).toMatchObject({
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 600,
    });
    const response = await visit(query);
    expect(response.status).toBe(303);
    expect(goesTo(response)).toBe('http://localhost:3100/pitches/123#send');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('referrer-policy')).toBe('no-referrer');
    expect(await getMailbox(asha)).toMatchObject({ address: ASHA, status: 'connected' });
    expect(jar.has(COOKIE)).toBe(false);
  });

  it('says what went wrong on Preferences, with the way back', async () => {
    const cancelled = await visit(google.approve(await start(), 'cancel'));
    expect(goesTo(cancelled)).toBe(
      'http://localhost:3100/preferences?gmail=cancelled&back=%2Fpitches%2F123',
    );
    const unticked = await visit(
      google.approve(await start('/preferences'), { address: ASHA, scopes: [SEND_SCOPE] }),
    );
    expect(goesTo(unticked)).toBe('http://localhost:3100/preferences?gmail=missing_read');
    expect(await getMailbox(asha)).toBeNull();
  });

  it.each([
    'https://evil.example/',
    '//evil.example',
    '/\\evil.example',
    '/pitches/1/../../x',
    '/pitches/1\n',
    '/api/gmail/callback',
    null,
    { toString: () => '/preferences' },
  ])('will not come back to %j', async (returnTo) => {
    expect(await startConnectAction(returnTo)).toMatchObject({ ok: false });
    expect(jar.has(COOKIE)).toBe(false);
  });

  it('ignores a return address added to Google’s answer', async () => {
    const query = google.approve(await start(), { address: ASHA });
    const response = await visit({ ...query, returnTo: 'https://evil.example', back: '//evil' });
    expect(goesTo(response)).toBe('http://localhost:3100/pitches/123#send');
  });

  it('refuses an answer meant for someone else, and connects nobody', async () => {
    // Ravi starts, agrees at Google with their own mailbox, and gets Asha to open the link.
    const ashaBrowser = jar;
    jar = await browserOf(ravi);
    const query = google.approve(await start(), { address: 'ravi.fictional@gmail.example' });
    const raviBrowser = jar;
    jar = ashaBrowser;
    const response = await visit(query);
    expect(goesTo(response)).toBe('http://localhost:3100/preferences?gmail=expired');
    expect(await getMailbox(asha)).toBeNull();
    expect(google.count('POST /token')).toBe(0);
    // It did not use up Ravi's own attempt either.
    jar = raviBrowser;
    expect(goesTo(await visit(query))).toBe('http://localhost:3100/pitches/123#send');
  });

  it('refuses a replayed answer, a missing cookie and another browser', async () => {
    const query = google.approve(await start(), { address: ASHA });
    await visit(query);
    expect(goesTo(await visit(query))).toContain('gmail=expired');

    const second = google.approve(await start(), { address: ASHA });
    jar.delete(COOKIE);
    expect(goesTo(await visit(second))).toContain('gmail=expired');

    // The same person, signed in on another browser.
    const third = google.approve(await start(), { address: ASHA });
    jar = await browserOf(asha);
    expect(goesTo(await visit(third))).toContain('gmail=expired');
    expect(google.count('POST /token')).toBe(1);
  });

  it('sends someone signed out to sign in, and a hiring account to its own home', async () => {
    const query = google.approve(await start(), { address: ASHA });
    jar = await browserOf(null);
    expect(goesTo(await visit(query))).toBe('http://localhost:3100/sign-in');
    expect(await startConnectAction('/preferences')).toMatchObject({ ok: false });
    expect(await disconnectMailboxAction()).toMatchObject({ ok: false });
    jar = await browserOf(await createTestUser('kabir', 'hiring'));
    expect(goesTo(await visit(query))).toBe('http://localhost:3100/hiring');
    expect(await startConnectAction('/preferences')).toMatchObject({ ok: false });
    expect(await getMailbox(asha)).toBeNull();
  });

  it('takes a repeated or oversized answer as no answer', async () => {
    const base = 'http://localhost:3100/api/gmail/callback';
    for (const query of ['', '?state=a&state=b&code=c', `?state=x&code=${'y'.repeat(5000)}`]) {
      expect(goesTo(await GET(new Request(base + query)))).toBe(
        'http://localhost:3100/preferences?gmail=expired',
      );
    }
  });

  it('does not start where mail does not go by Gmail', async () => {
    process.env.MAIL_ADAPTER = 'dev';
    resetConfig();
    expect(await startConnectAction('/preferences')).toEqual({
      ok: false,
      error: 'Connecting Gmail is not set up here.',
    });
  });

  it('disconnects only the caller’s mailbox, and says when Google was not told', async () => {
    await visit(google.approve(await start(), { address: ASHA }));
    const ashaBrowser = jar;
    jar = await browserOf(ravi);
    expect(await disconnectMailboxAction()).toEqual({ ok: true, result: 'not_connected' });
    jar = ashaBrowser;
    google.failNext(/revoke/, 503);
    expect(await disconnectMailboxAction()).toEqual({ ok: true, result: 'not_told' });
    expect(await getMailbox(asha)).toBeNull();
  });

  it('never prints a token, a code, a state or the client secret, or sends one to the browser', async () => {
    const seen: string[] = [];
    const answers = [
      () => undefined,
      () => google.failNext(/token/, 500, { error: 'server_error' }),
      () => google.failNext(/profile/, 403, { error: { message: 'no' } }),
      () => google.failNext(/token/, 400, { error: 'invalid_grant' }),
    ];
    const secrets: string[] = [];
    for (const prepare of answers) {
      const query = google.approve(await start(), { address: ASHA });
      secrets.push(query.state!, query.code!, jar.get(COOKIE)!.value);
      prepare();
      const response = await visit(query);
      seen.push(goesTo(response)!, await response.text(), JSON.stringify([...response.headers]));
    }
    seen.push(JSON.stringify(await getMailbox(asha)));
    seen.push(JSON.stringify(await disconnectMailboxAction()));
    secrets.push(...google.secrets);
    // The log was watched: it does hold the failures, without the secrets.
    expect(printed.join('')).toContain('mailbox.connect_failed');
    const everything = [...printed, ...seen].join('\n');
    expect(secrets.length).toBeGreaterThan(12);
    for (const secret of secrets) expect(everything).not.toContain(secret);
    // Nor is one readable in the database.
    const { rows } = await getPool().query(
      `SELECT concat((SELECT json_agg(m) FROM mailboxes m),
                     (SELECT json_agg(a) FROM mailbox_connect_attempts a),
                     (SELECT json_agg(l) FROM audit_logs l), (SELECT json_agg(j) FROM jobs j)) AS all_rows`,
    );
    for (const secret of secrets) expect(rows[0].all_rows).not.toContain(secret);
  });
});
