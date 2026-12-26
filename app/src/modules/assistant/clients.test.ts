import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TransportResponse } from '@/adapters/web-research/transport';
import { closeDb, getPool } from '@/lib/db';
import { resetDatabase } from '@/test/db';
import { createTestUser } from '@/test/users';
import {
  cleanName,
  findClient,
  isAllowedRedirect,
  matchesRedirect,
  registerClient,
  type DocumentReader,
} from './clients';

const NOW = new Date('2026-12-27T06:00:00Z');
const DOC = 'https://assistant.example/oauth/client.json';

afterAll(() => closeDb());

describe('redirect addresses', () => {
  it.each([
    ['https://assistant.example/callback', true],
    ['http://localhost/callback', true],
    ['http://127.0.0.1:3118/callback', true],
    ['http://[::1]:9/callback', true],
    ['http://assistant.example/callback', false],
    ['http://localhost.evil.example/callback', false],
    ['https://user:pass@assistant.example/callback', false],
    ['https://assistant.example/callback#part', false],
    ['javascript:alert(1)', false],
    ['data:text/html,x', false],
    ['myapp://callback', false],
    ['/callback', false],
    [`https://assistant.example/${'a'.repeat(2000)}`, false],
  ])('%s allowed: %s', (uri, allowed) => expect(isAllowedRedirect(uri)).toBe(allowed));

  it.each([
    ['https://a.example/cb', 'https://a.example/cb', true],
    ['https://a.example/cb', 'https://a.example/cb/', false],
    ['https://a.example/cb', 'https://a.example/cb?x=1', false],
    ['https://a.example/cb', 'https://a.example:8443/cb', false],
    ['https://a.example/cb', 'https://A.example/cb', false],
    ['http://127.0.0.1/callback', 'http://127.0.0.1:49152/callback', true],
    ['http://localhost/callback', 'http://localhost:3118/callback', true],
    ['http://localhost:1/callback', 'http://localhost:3118/callback', true],
    ['http://localhost/callback', 'http://127.0.0.1:3118/callback', false],
    ['http://127.0.0.1/callback', 'http://127.0.0.1:3118/other', false],
    ['http://127.0.0.1/callback', 'http://127.0.0.1:3118/callback?next=x', false],
    ['http://127.0.0.1/callback', 'https://127.0.0.1:3118/callback', false],
    ['http://127.0.0.1/callback', 'http://127.0.0.1:3118@evil.example/callback', false],
  ])('registered %s, asked for %s: %s', (registered, asked, matches) =>
    expect(matchesRedirect([registered], asked)).toBe(matches),
  );
});

it('an app’s name is one short line with nothing hidden in it', () => {
  expect(cleanName('  My\n\u202Eapp\u200b  name ')).toBe('My app name');
  expect(cleanName('x'.repeat(300))).toHaveLength(60);
  expect(cleanName(undefined)).toBe('Unnamed app');
  expect(cleanName('\u0000\u200b')).toBe('Unnamed app');
});

describe('an app that registers itself', () => {
  beforeEach(() => resetDatabase());

  it('gets a key, no secret, and is found by it', async () => {
    const made = await registerClient(
      {
        client_name: 'Test Assistant',
        redirect_uris: ['http://127.0.0.1/callback'],
        token_endpoint_auth_method: 'client_secret_basic',
        something_new: { nested: true },
      },
      { ip: '192.0.2.1', now: NOW },
    );
    expect(made.key).toMatch(/^rolish_app_[A-Za-z0-9_-]{22}$/);
    expect(await findClient(made.key, { userId: 0, now: NOW })).toMatchObject({
      kind: 'registered',
      name: 'Test Assistant',
      redirectUris: ['http://127.0.0.1/callback'],
    });
    expect(await findClient('rolish_app_unknown', { userId: 0, now: NOW })).toBeNull();
    const { rows } = await getPool().query('SELECT ip_hash FROM oauth_clients');
    expect(JSON.stringify(rows)).not.toContain('192.0.2.1');
  });

  it.each([
    [{}, 'invalid_redirect_uri'],
    [{ redirect_uris: [] }, 'invalid_redirect_uri'],
    [{ redirect_uris: ['http://evil.example/cb'] }, 'invalid_redirect_uri'],
    [{ redirect_uris: ['https://a.example/cb', 'myapp://cb'] }, 'invalid_redirect_uri'],
    [
      { redirect_uris: Array.from({ length: 11 }, (_, i) => `https://a.example/${i}`) },
      'invalid_redirect_uri',
    ],
    ['text', 'invalid_client_metadata'],
    [null, 'invalid_client_metadata'],
    [
      { redirect_uris: ['https://a.example/cb'], grant_types: ['client_credentials'] },
      'invalid_client_metadata',
    ],
    [
      { redirect_uris: ['https://a.example/cb'], response_types: ['token'] },
      'invalid_client_metadata',
    ],
  ])('refuses %j', async (input, code) => {
    await expect(registerClient(input, { ip: null, now: NOW })).rejects.toMatchObject({ code });
    expect((await getPool().query('SELECT 1 FROM oauth_clients')).rowCount).toBe(0);
  });

  it('one address cannot register apps without end', async () => {
    const one = (ip: string | null, now = NOW) =>
      registerClient({ redirect_uris: ['https://a.example/cb'] }, { ip, now });
    for (let i = 0; i < 20; i += 1) await one('192.0.2.1');
    await expect(one('192.0.2.1')).rejects.toMatchObject({ status: 429 });
    await one('192.0.2.2');
    await one('192.0.2.1', new Date(NOW.getTime() + 61 * 60_000));
  });

  const APP = { redirect_uris: ['https://a.example/cb'] };
  const hoursOn = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000);
  const outcomes = async (work: Promise<unknown>[]) => {
    const done = await Promise.allSettled(work);
    return done.filter((one) => one.status === 'fulfilled').length;
  };

  it('callers whose address is not known share a small limit of their own, also at once', async () => {
    const many = Array.from({ length: 70 }, () => registerClient(APP, { ip: null, now: NOW }));
    expect(await outcomes(many)).toBe(60);
    // Nobody with a known address pays for it, and an hour later there is room again.
    await registerClient(APP, { ip: '192.0.2.1', now: NOW });
    await registerClient(APP, { ip: null, now: hoursOn(1.1) });
  });

  it('a day of registrations nobody used does not stop the next app', async () => {
    await getPool().query(
      `INSERT INTO oauth_clients (client_key, kind, name, redirect_uris, ip_hash, created_at)
       SELECT 'rolish_app_x' || n, 'registered', 'x', '{https://a.example/cb}', lpad(n::text, 64, '0'), $1
       FROM generate_series(1, 2500) n`,
      [NOW],
    );
    await expect(registerClient(APP, { ip: '192.0.2.1', now: NOW })).rejects.toMatchObject({
      status: 429,
    });
    await registerClient(APP, { ip: '192.0.2.1', now: hoursOn(2) });
  });

  it('an app nobody connected is forgotten after a week, one that somebody did is not', async () => {
    const unused = await registerClient(APP, { ip: null, now: NOW });
    const used = await registerClient(APP, { ip: null, now: NOW });
    await getPool().query(
      `INSERT INTO oauth_grants (user_id, oauth_client_id, can_draft, resource) VALUES ($1, $2, false, 'x')`,
      [await createTestUser('asha'), used.id],
    );
    const find = (key: string) => findClient(key, { userId: 0, now: NOW });
    await registerClient(APP, { ip: null, now: hoursOn(6 * 24) });
    expect(await find(unused.key)).not.toBeNull();
    await registerClient(APP, { ip: null, now: hoursOn(7 * 24 + 1) });
    expect(await find(unused.key)).toBeNull();
    expect(await find(used.key)).not.toBeNull();
  });
});

describe('an app described by a document at its own address', () => {
  let asha: number;
  const doc = (change: object = {}) => ({
    client_id: DOC,
    client_name: 'Example Assistant',
    redirect_uris: ['https://assistant.example/callback', 'http://127.0.0.1/callback'],
    token_endpoint_auth_method: 'none',
    ...change,
  });
  const reader = (body: unknown, response: Partial<TransportResponse> = {}): DocumentReader =>
    vi.fn(async () => ({
      status: 200,
      headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
      ...response,
    }));
  const find = (readDocument: DocumentReader, key = DOC, now = NOW) =>
    findClient(key, { userId: asha, now, readDocument });

  beforeEach(async () => {
    await resetDatabase();
    asha = await createTestUser('asha');
  });

  it('is read once, kept while fresh, then read again', async () => {
    const first = reader(doc());
    expect(await find(first)).toMatchObject({
      key: DOC,
      kind: 'document',
      name: 'Example Assistant',
    });
    const second = reader(doc({ client_name: 'Renamed' }));
    expect((await find(second))?.name).toBe('Example Assistant');
    expect(second).not.toHaveBeenCalled();
    const later = new Date(NOW.getTime() + 6 * 60_000);
    expect((await find(second, DOC, later))?.name).toBe('Renamed');
    expect((await getPool().query('SELECT 1 FROM oauth_clients')).rowCount).toBe(1);
  });

  it('is accepted when it offers "none" among several ways to prove itself', async () => {
    const both = doc({
      token_endpoint_auth_method: 'private_key_jwt',
      token_endpoint_auth_methods_supported: ['none', 'private_key_jwt'],
    });
    expect(await find(reader(both))).toMatchObject({ kind: 'document' });
  });

  it.each([
    ['another client_id', doc({ client_id: `${DOC}2` })],
    ['no client_id', doc({ client_id: undefined })],
    ['no name', doc({ client_name: undefined })],
    ['no redirect addresses', doc({ redirect_uris: [] })],
    ['a redirect to another site', doc({ redirect_uris: ['https://evil.example/cb'] })],
    ['a redirect that is not https', doc({ redirect_uris: ['http://assistant.example/cb'] })],
    ['a shared secret', doc({ client_secret: 'x' })],
    ['only a key-based sign-in', doc({ token_endpoint_auth_method: 'private_key_jwt' })],
    ['not JSON', 'nope'],
    ['a list', [doc()]],
  ])('is refused with %s', async (_name, body) => {
    await expect(find(reader(body))).rejects.toMatchObject({ code: 'invalid_client' });
    expect((await getPool().query('SELECT 1 FROM oauth_clients')).rowCount).toBe(0);
  });

  it.each([
    ['a redirect answer', { status: 302, headers: { location: 'http://169.254.169.254/' } }],
    ['a missing page', { status: 404 }],
    ['a web page', { headers: { 'content-type': 'text/html' } }],
  ])('is refused when the address gives %s', async (_name, response) => {
    await expect(find(reader(doc(), response))).rejects.toMatchObject({ code: 'invalid_client' });
  });

  it.each([
    'http://assistant.example/client.json',
    'https://assistant.example',
    'https://assistant.example/',
    'https://127.0.0.1/client.json',
    'https://[::1]/client.json',
    'https://localhost/client.json',
    'https://assistant.example:8443/client.json',
    'https://user@assistant.example/client.json',
    'https://assistant.example/client.json#x',
    'https://assistant.example/client.json?x=1',
    'https://assistant.example/a/../client.json',
    'https://ASSISTANT.example/client.json',
    `https://assistant.example/${'a'.repeat(500)}`,
  ])('%s is never contacted', async (key) => {
    const read = reader(doc());
    await expect(find(read, key)).rejects.toMatchObject({ code: 'invalid_client' });
    expect(read).not.toHaveBeenCalled();
  });

  it('the real reader refuses a name that leads to a private address', async () => {
    const transport = vi.fn();
    const { createDocumentReader } = await import('./clients');
    for (const address of ['127.0.0.1', '10.0.0.8', '169.254.169.254', '::1', 'fd00::1']) {
      const read = createDocumentReader({
        resolver: async () => [{ address, family: address.includes(':') ? 6 : 4 }],
        transport,
      });
      await expect(find(read)).rejects.toMatchObject({ code: 'invalid_client' });
    }
    expect(transport).not.toHaveBeenCalled();
  });

  it('the real reader goes to the address it checked, with a size and a time limit', async () => {
    const transport = vi.fn(async () => ({
      status: 200,
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify(doc()),
    }));
    const { createDocumentReader } = await import('./clients');
    const read = createDocumentReader({
      resolver: async () => [{ address: '93.184.215.14', family: 4 }],
      transport,
    });
    await find(read);
    expect(transport).toHaveBeenCalledExactlyOnceWith(
      DOC,
      expect.objectContaining({ address: '93.184.215.14', maxBytes: 10_240, timeoutMs: 5000 }),
    );
    // What is sent says nothing about the person or this installation.
    expect(JSON.stringify(transport.mock.calls)).not.toMatch(/asha|cookie|authorization/i);
  });

  it('one person cannot make Rolish read addresses without end', async () => {
    for (let i = 0; i < 30; i += 1) {
      const key = `https://assistant.example/${i}.json`;
      await find(reader(doc({ client_id: key })), key);
    }
    const read = reader(doc());
    await expect(find(read)).rejects.toMatchObject({ status: 429 });
    expect(read).not.toHaveBeenCalled();
  });

  it('nor by asking for 200 of them at the same moment', async () => {
    let reads = 0;
    await Promise.allSettled(
      Array.from({ length: 200 }, (_, i) => {
        const key = `https://assistant.example/${i}.json`;
        return find(async (url) => {
          reads += 1;
          return reader(doc({ client_id: key }))(url);
        }, key);
      }),
    );
    expect(reads).toBe(30);
  });
});
