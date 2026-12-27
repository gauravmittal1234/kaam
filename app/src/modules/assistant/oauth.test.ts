import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { resetConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import { createSession } from '@/lib/auth/sessions';
import { resetDatabase } from '@/test/db';
import { createTestUser } from '@/test/users';
import type { Client } from './clients';
import { listConnections, removeConnection } from './connections';
import {
  approveRequest,
  denyRequest,
  exchangeToken,
  readRequest,
  revokeToken,
  verifyAccessToken,
} from './oauth';
import {
  approvedCode,
  CALLBACK,
  codeForm,
  connect,
  queryFor,
  registerApp,
  resource,
} from './testing';

const NOW = new Date('2026-12-27T06:00:00Z');
const after = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const at = { now: NOW };

let asha: number;
let ravi: number;
let app: Client;

beforeEach(async () => {
  await resetDatabase();
  asha = await createTestUser('asha');
  ravi = await createTestUser('ravi');
  app = await registerApp();
});
afterAll(() => closeDb());

const refreshForm = (client: Client, token: string, change: Record<string, string> = {}) =>
  new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: token,
    client_id: client.key,
    ...change,
  });
const auditActions = async () =>
  (await getPool().query<{ action: string }>('SELECT action FROM audit_logs ORDER BY id')).rows.map(
    (row) => row.action,
  );

describe('reading a request to connect', () => {
  it('says who asks, where it returns to and what it wants', async () => {
    expect(await readRequest(asha, queryFor(app), at)).toMatchObject({
      kind: 'ask',
      appName: 'Test Assistant',
      isChecked: false,
      returnsTo: null,
      wantsDrafts: true,
    });
    expect(
      await readRequest(asha, queryFor(app, { scope: 'rolish:read unknown' }), at),
    ).toMatchObject({ kind: 'ask', wantsDrafts: false });
    // Older apps name no scope and no resource: the token is still only for /mcp.
    expect(
      await readRequest(asha, queryFor(app, { scope: null, resource: null }), at),
    ).toMatchObject({ kind: 'ask', wantsDrafts: true });
  });

  it.each([
    ['an unknown app', { client_id: 'rolish_app_nobody' }],
    ['no app', { client_id: null }],
    ['no redirect address', { redirect_uri: null }],
    ['another redirect address', { redirect_uri: 'https://evil.example/callback' }],
    ['another path', { redirect_uri: 'http://127.0.0.1:49152/other' }],
    ['another loopback name', { redirect_uri: 'http://localhost:49152/callback' }],
  ])('with %s it goes nowhere: the page says no', async (_name, change) => {
    const answer = await readRequest(asha, queryFor(app, change), at);
    expect(answer.kind).toBe('refuse');
    expect(JSON.stringify(answer)).not.toContain('evil.example');
  });

  it('a value given twice is refused', async () => {
    const twice = `${queryFor(app)}&redirect_uri=${encodeURIComponent('https://evil.example/')}`;
    expect((await readRequest(asha, twice, at)).kind).toBe('refuse');
    expect((await readRequest(asha, `${queryFor(app)}&client_id=x`, at)).kind).toBe('refuse');
  });

  it.each([
    [{ response_type: 'token' }, 'unsupported_response_type'],
    [{ code_challenge: null }, 'invalid_request'],
    [{ code_challenge: 'short' }, 'invalid_request'],
    [{ code_challenge_method: 'plain' }, 'invalid_request'],
    [{ code_challenge_method: null }, 'invalid_request'],
    [{ resource: 'https://other.example/mcp' }, 'invalid_target'],
    [{ scope: 'admin' }, 'invalid_scope'],
  ])('%j goes back to the app with %s', async (change, error) => {
    const answer = await readRequest(asha, queryFor(app, change), at);
    if (answer.kind !== 'return') throw new Error(`Expected a return, got ${answer.kind}.`);
    const url = new URL(answer.redirectTo);
    expect(url.origin + url.pathname).toBe(CALLBACK);
    expect(url.searchParams.get('error')).toBe(error);
    expect(url.searchParams.get('state')).toBe('state-1');
    expect(url.searchParams.get('iss')).toBe(new URL(resource()).origin);
  });
});

describe('approving', () => {
  it('returns a code, the state and the issuer, and stores only a hash', async () => {
    const { redirectTo } = await approveRequest(asha, queryFor(app), { allowDrafts: true }, at);
    const url = new URL(redirectTo);
    expect(url.origin + url.pathname).toBe(CALLBACK);
    expect(url.searchParams.get('state')).toBe('state-1');
    expect(url.searchParams.get('iss')).toBe(new URL(resource()).origin);
    const code = url.searchParams.get('code') as string;
    expect(code.length).toBeGreaterThan(40);
    const { rows } = await getPool().query('SELECT * FROM oauth_codes');
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(code);
    // Nothing is connected until the app exchanges the code.
    expect(await listConnections(asha, at)).toEqual([]);
  });

  it('declining sends access_denied and issues nothing', async () => {
    const { redirectTo } = await denyRequest(asha, queryFor(app), at);
    expect(new URL(redirectTo).searchParams.get('error')).toBe('access_denied');
    expect((await getPool().query('SELECT 1 FROM oauth_codes')).rowCount).toBe(0);
  });

  it('checks the whole request again', async () => {
    const bad = queryFor(app, { redirect_uri: 'https://evil.example/callback' });
    await expect(approveRequest(asha, bad, { allowDrafts: true }, at)).rejects.toThrow();
    await expect(denyRequest(asha, bad, at)).rejects.toThrow();
  });

  it('is refused for a hiring account', async () => {
    const hiring = await createTestUser('priya', 'hiring');
    await expect(
      approveRequest(hiring, queryFor(app), { allowDrafts: true }, at),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('stops at 20 connections', async () => {
    for (let i = 0; i < 20; i += 1) await connect(asha, { client: app, ...at });
    await expect(
      approveRequest(asha, queryFor(app), { allowDrafts: true }, at),
    ).rejects.toMatchObject({ code: 'conflict' });
    await connect(ravi, { client: app, ...at });
  });
});

describe('exchanging a code', () => {
  it('gives a short token for this person, app and address, stored only as a hash', async () => {
    const tokens = await connect(asha, { client: app, ...at });
    expect(tokens).toMatchObject({
      token_type: 'Bearer',
      expires_in: 1800,
      scope: 'rolish:read rolish:draft',
    });
    expect(await verifyAccessToken(tokens.access_token, at)).toMatchObject({
      userId: asha,
      appName: 'Test Assistant',
      clientKey: app.key,
      canDraft: true,
      resource: resource(),
    });
    const { rows } = await getPool().query('SELECT * FROM oauth_tokens');
    expect(rows).toHaveLength(2);
    expect(JSON.stringify(rows)).not.toContain(tokens.access_token);
    expect(JSON.stringify(rows)).not.toContain(tokens.refresh_token);
  });

  it('the person can leave drafting out, whatever the app asked for', async () => {
    const tokens = await connect(asha, { client: app, allowDrafts: false, ...at });
    expect(tokens.scope).toBe('rolish:read');
    expect(await verifyAccessToken(tokens.access_token, at)).toMatchObject({ canDraft: false });
  });

  it('stops working, and cannot be renewed, once the person is not on the invited list', async () => {
    const tokens = await connect(asha, { client: app, ...at });
    process.env.INVITED_EMAILS = 'ravi@example.test';
    resetConfig();
    try {
      expect(await verifyAccessToken(tokens.access_token, at)).toBeNull();
      await expect(exchangeToken(refreshForm(app, tokens.refresh_token), at)).rejects.toMatchObject(
        { code: 'invalid_grant' },
      );
    } finally {
      delete process.env.INVITED_EMAILS;
      resetConfig();
    }
    expect(await verifyAccessToken(tokens.access_token, at)).toMatchObject({ userId: asha });
  });

  it('and cannot add drafting the app did not ask for', async () => {
    const { redirectTo } = await approveRequest(
      asha,
      queryFor(app, { scope: 'rolish:read' }),
      { allowDrafts: true },
      at,
    );
    const code = new URL(redirectTo).searchParams.get('code') as string;
    expect((await exchangeToken(codeForm(app, code), at)).scope).toBe('rolish:read');
  });

  it('a code used twice is refused and ends the connection it made', async () => {
    const code = await approvedCode(asha, app, at);
    const tokens = await exchangeToken(codeForm(app, code), at);
    await expect(exchangeToken(codeForm(app, code), at)).rejects.toMatchObject({
      code: 'invalid_grant',
    });
    expect(await verifyAccessToken(tokens.access_token, at)).toBeNull();
    await expect(exchangeToken(refreshForm(app, tokens.refresh_token), at)).rejects.toMatchObject({
      code: 'invalid_grant',
    });
    expect(await auditActions()).toContain('assistant.code_reused');
  });

  it('two exchanges at the same moment make one connection at most', async () => {
    const code = await approvedCode(asha, app, at);
    const both = await Promise.allSettled([
      exchangeToken(codeForm(app, code), at),
      exchangeToken(codeForm(app, code), at),
    ]);
    expect(both.filter((one) => one.status === 'fulfilled')).toHaveLength(1);
    expect((await getPool().query('SELECT 1 FROM oauth_grants')).rowCount).toBe(1);
  });

  it.each([
    ['a wrong verifier', { code_verifier: 'x'.repeat(43) }, 'invalid_grant'],
    ['no verifier', { code_verifier: null }, 'invalid_request'],
    ['another redirect address', { redirect_uri: 'http://127.0.0.1:1/callback' }, 'invalid_grant'],
    ['an unknown code', { code: 'nope' }, 'invalid_grant'],
    ['another resource', { resource: 'https://other.example/mcp' }, 'invalid_target'],
    ['no app', { client_id: null }, 'invalid_request'],
    ['another kind of grant', { grant_type: 'client_credentials' }, 'unsupported_grant_type'],
    ['no kind of grant', { grant_type: null }, 'invalid_request'],
  ])('is refused with %s', async (_name, change, error) => {
    const code = await approvedCode(asha, app, at);
    await expect(exchangeToken(codeForm(app, code, change), at)).rejects.toMatchObject({
      code: error,
    });
    expect((await getPool().query('SELECT 1 FROM oauth_tokens')).rowCount).toBe(0);
  });

  it('is refused for another app, and once the code is two minutes old', async () => {
    const other = await registerApp('Other');
    const code = await approvedCode(asha, app, at);
    await expect(exchangeToken(codeForm(other, code), at)).rejects.toMatchObject({
      code: 'invalid_grant',
    });
    await expect(exchangeToken(codeForm(app, code), { now: after(2.1) })).rejects.toMatchObject({
      code: 'invalid_grant',
    });
  });
});

describe('refreshing', () => {
  it('gives a new pair each time, and the old refresh token stops working', async () => {
    const one = await connect(asha, { client: app, ...at });
    const two = await exchangeToken(refreshForm(app, one.refresh_token), { now: after(25) });
    expect(two.refresh_token).not.toBe(one.refresh_token);
    expect(await verifyAccessToken(one.access_token, { now: after(31) })).toBeNull();
    expect(await verifyAccessToken(two.access_token, { now: after(31) })).toMatchObject({
      userId: asha,
    });
    const three = await exchangeToken(refreshForm(app, two.refresh_token), { now: after(50) });
    expect(three.scope).toBe('rolish:read rolish:draft');
    expect(await listConnections(asha, { now: after(50) })).toHaveLength(1);
  });

  it('a refresh token seen twice ends the whole connection', async () => {
    const one = await connect(asha, { client: app, ...at });
    const two = await exchangeToken(refreshForm(app, one.refresh_token), at);
    await expect(exchangeToken(refreshForm(app, one.refresh_token), at)).rejects.toMatchObject({
      code: 'invalid_grant',
    });
    expect(await verifyAccessToken(two.access_token, at)).toBeNull();
    await expect(exchangeToken(refreshForm(app, two.refresh_token), at)).rejects.toMatchObject({
      code: 'invalid_grant',
    });
    expect(await listConnections(asha, at)).toEqual([]);
    expect(await auditActions()).toContain('assistant.token_reused');
  });

  it.each([
    [{ resource: 'https://other.example/mcp' }, 'invalid_target'],
    [{ client_id: 'rolish_app_other' }, 'invalid_grant'],
    [{ refresh_token: 'nope' }, 'invalid_grant'],
    [{ scope: 'rolish:read rolish:send' }, 'invalid_scope'],
  ])('%j is refused with %s and changes nothing', async (change, code) => {
    const one = await connect(asha, { client: app, ...at });
    await expect(
      exchangeToken(refreshForm(app, one.refresh_token, change as Record<string, string>), at),
    ).rejects.toMatchObject({ code });
    await exchangeToken(refreshForm(app, one.refresh_token), at);
  });

  it('cannot add drafting that was left out, nor use an access token to refresh', async () => {
    const one = await connect(asha, { client: app, allowDrafts: false, ...at });
    await expect(
      exchangeToken(refreshForm(app, one.refresh_token, { scope: 'rolish:draft' }), at),
    ).rejects.toMatchObject({ code: 'invalid_scope' });
    await expect(exchangeToken(refreshForm(app, one.access_token), at)).rejects.toMatchObject({
      code: 'invalid_grant',
    });
  });

  it('stops 30 days after the last use', async () => {
    const one = await connect(asha, { client: app, ...at });
    const late = after(30 * 24 * 60 + 1);
    expect(await listConnections(asha, { now: late })).toEqual([]);
    await expect(
      exchangeToken(refreshForm(app, one.refresh_token), { now: late }),
    ).rejects.toMatchObject({ code: 'invalid_grant' });
  });
});

describe('which tokens work', () => {
  it('not a refresh token, a code, a web session or nothing at all', async () => {
    const tokens = await connect(asha, { client: app, ...at });
    const session = await createSession(asha, at);
    const code = await approvedCode(asha, app, at);
    for (const token of [tokens.refresh_token, session.token, code, '', 'x']) {
      expect(await verifyAccessToken(token, at)).toBeNull();
    }
  });

  it('none once the person’s account is closed', async () => {
    const tokens = await connect(asha, { client: app, ...at });
    await getPool().query('UPDATE users SET deleted_at = now() WHERE id = $1', [asha]);
    expect(await verifyAccessToken(tokens.access_token, at)).toBeNull();
    await expect(exchangeToken(refreshForm(app, tokens.refresh_token), at)).rejects.toMatchObject({
      code: 'invalid_grant',
    });
  });

  it('one issued for another address is reported with that address, for the check at /mcp', async () => {
    const tokens = await connect(asha, { client: app, ...at });
    await getPool().query("UPDATE oauth_grants SET resource = 'https://other.example/mcp'");
    expect(await verifyAccessToken(tokens.access_token, at)).toMatchObject({
      resource: 'https://other.example/mcp',
    });
  });
});

describe('ending a connection', () => {
  it('the person removes it, and its tokens stop at once', async () => {
    const tokens = await connect(asha, { client: app, ...at });
    const [connection] = await listConnections(asha, at);
    expect(connection).toMatchObject({
      name: 'Test Assistant',
      returnsTo: 'an app on your computer',
      canDraft: true,
      connectedAt: NOW,
    });
    await removeConnection(asha, connection!.connectionId, at);
    expect(await verifyAccessToken(tokens.access_token, at)).toBeNull();
    await expect(exchangeToken(refreshForm(app, tokens.refresh_token), at)).rejects.toMatchObject({
      code: 'invalid_grant',
    });
    expect(await listConnections(asha, at)).toEqual([]);
  });

  it('nobody can see or remove another person’s', async () => {
    const tokens = await connect(asha, { client: app, ...at });
    const [connection] = await listConnections(asha, at);
    expect(await listConnections(ravi, at)).toEqual([]);
    await expect(removeConnection(ravi, connection!.connectionId, at)).rejects.toMatchObject({
      code: 'not_found',
    });
    await expect(removeConnection(ravi, 999_999, at)).rejects.toMatchObject({ code: 'not_found' });
    expect(await verifyAccessToken(tokens.access_token, at)).not.toBeNull();
  });

  it('the app can end its own, and only its own', async () => {
    const tokens = await connect(asha, { client: app, ...at });
    const other = await registerApp('Other');
    const form = (client: Client) =>
      new URLSearchParams({ token: tokens.refresh_token, client_id: client.key });
    await revokeToken(form(other), at);
    expect(await verifyAccessToken(tokens.access_token, at)).not.toBeNull();
    await revokeToken(new URLSearchParams({ token: 'unknown', client_id: app.key }), at);
    await revokeToken(form(app), at);
    expect(await verifyAccessToken(tokens.access_token, at)).toBeNull();
  });
});
