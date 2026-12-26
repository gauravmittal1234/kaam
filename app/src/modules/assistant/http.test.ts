import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GET as serverMetadata } from '@/app/.well-known/oauth-authorization-server/route';
import { GET as resourceMetadata } from '@/app/.well-known/oauth-protected-resource/mcp/route';
import { DELETE, GET, POST } from '@/app/mcp/route';
import { POST as register } from '@/app/oauth/register/route';
import { POST as revoke } from '@/app/oauth/revoke/route';
import { POST as token } from '@/app/oauth/token/route';
import { createSession, getSessionUser } from '@/lib/auth/sessions';
import { getConfig, resetConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import { resetDatabase } from '@/test/db';
import { useTestPorts } from '@/test/ports';
import { createTestUser } from '@/test/users';
import { listActivity, listConnections } from './connections';
import { approvedCode, codeForm, connect, registerApp } from './testing';
import { TOOLS } from './tools';

/** The addresses an app talks to, called the way Next.js calls them. */

let asha: number;
let bearer: string;
const url = (path: string) => `${getConfig().appUrl}${path}`;

const META = {
  'io.modelcontextprotocol/protocolVersion': '2026-07-28',
  'io.modelcontextprotocol/clientInfo': { name: 'test', version: '1' },
  'io.modelcontextprotocol/clientCapabilities': {},
};
/** One call as a 2026-07-28 client makes it. */
function call(
  method: string,
  params: Record<string, unknown> = {},
  headers: Record<string, string | undefined> = {},
): Promise<Response> {
  const all: Record<string, string | undefined> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    'MCP-Protocol-Version': '2026-07-28',
    'Mcp-Method': method,
    'Mcp-Name': params.name as string | undefined,
    Host: new URL(getConfig().appUrl).host,
    Authorization: `Bearer ${bearer}`,
    ...headers,
  };
  return POST(
    new Request(url('/mcp'), {
      method: 'POST',
      headers: Object.entries(all).filter((one): one is [string, string] => one[1] !== undefined),
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method,
        params: { ...params, _meta: META },
      }),
    }),
  );
}
const form = (path: string, body: URLSearchParams) =>
  new Request(url(path), { method: 'POST', body });

beforeEach(async () => {
  await resetDatabase();
  useTestPorts();
  asha = await createTestUser('asha');
  bearer = (await connect(asha)).access_token;
});
afterEach(() => {
  delete process.env.MCP_ENABLED;
  resetConfig();
});
afterAll(() => closeDb());

describe('/mcp', () => {
  it('lists the tools for a signed-in assistant, in both generations of the protocol', async () => {
    const modern = await call('tools/list');
    expect(modern.status).toBe(200);
    const { result } = (await modern.json()) as { result: { tools: Record<string, unknown>[] } };
    expect(result.tools.map((tool) => tool.name)).toEqual(TOOLS.map((tool) => tool.name));
    expect(result.tools.find((tool) => tool.name === 'get_role')).toMatchObject({
      inputSchema: { type: 'object', additionalProperties: false, required: ['role_id'] },
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    });

    const older = await POST(
      new Request(url('/mcp'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          Host: new URL(getConfig().appUrl).host,
          Authorization: `Bearer ${bearer}`,
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2025-06-18',
            capabilities: {},
            clientInfo: { name: 'older', version: '1' },
          },
        }),
      }),
    );
    expect(older.status).toBe(200);
    const text = await older.text();
    expect(text).toContain('"serverInfo"');
    expect(text).toContain('cannot send');
  });

  it('a read-only connection is not offered the drafting tools', async () => {
    bearer = (await connect(asha, { allowDrafts: false })).access_token;
    const { result } = (await (await call('tools/list')).json()) as {
      result: { tools: { name: string }[] };
    };
    expect(result.tools.map((tool) => tool.name)).toEqual(
      TOOLS.filter((tool) => tool.level === 'read').map((tool) => tool.name),
    );
  });

  it('runs a tool, notes the use, and records even a call with bad input', async () => {
    const answer = await call('tools/call', { name: 'list_pitches', arguments: {} });
    const { result } = (await answer.json()) as { result: { content: { text: string }[] } };
    expect(JSON.parse(result.content[0]!.text)).toMatchObject({ pitches: [] });
    expect((await listConnections(asha))[0]!.lastUsedAt).toBeInstanceOf(Date);
    const bad = await call('tools/call', { name: 'get_role', arguments: { role_id: 'x' } });
    expect(await bad.json()).toMatchObject({ result: { isError: true } });
    expect((await listActivity(asha)).map((one) => [one.tool, one.outcome])).toEqual([
      ['get_role', 'refused'],
      ['list_pitches', 'ok'],
    ]);
  });

  it('without a token it says where to sign in', async () => {
    const answer = await call('tools/list', {}, { Authorization: undefined });
    expect(answer.status).toBe(401);
    const challenge = answer.headers.get('www-authenticate') ?? '';
    expect(challenge).toMatch(/^Bearer /);
    expect(challenge).toContain(
      `resource_metadata="${url('/.well-known/oauth-protected-resource/mcp')}"`,
    );
    expect(challenge).toContain('scope="rolish:read rolish:draft"');
    expect(answer.headers.get('cache-control')).toContain('no-store');
  });

  it('a web session, as a cookie or as a bearer, and a notetaker token do not work here', async () => {
    const session = await createSession(asha, {});
    const cookie = await call(
      'tools/list',
      {},
      {
        Authorization: undefined,
        Cookie: `rolish_session=${session.token}; __Host-rolish_session=${session.token}`,
      },
    );
    expect(cookie.status).toBe(401);
    for (const other of [session.token, 'rnt_notetaker-token', 'Bearer', '']) {
      const answer = await call('tools/list', {}, { Authorization: `Bearer ${other}` });
      expect(answer.status).toBe(401);
    }
    expect(
      (await call('tools/list', {}, { Authorization: `Basic ${btoa(`x:${bearer}`)}` })).status,
    ).toBe(401);
  });

  it('an assistant’s token is not a web session', async () => {
    const tokens = await connect(asha);
    expect(await getSessionUser(tokens.access_token)).toBeNull();
    expect(await getSessionUser(tokens.refresh_token)).toBeNull();
    expect(await getSessionUser((await createSession(asha, {})).token)).toMatchObject({ id: asha });
  });

  it('a token for another address, an expired one and a refresh token do not work', async () => {
    await getPool().query("UPDATE oauth_grants SET resource = 'https://other.example/mcp'");
    expect((await call('tools/list')).status).toBe(401);
    const tokens = await connect(asha);
    bearer = tokens.refresh_token;
    expect((await call('tools/list')).status).toBe(401);
    bearer = tokens.access_token;
    expect((await call('tools/list')).status).toBe(200);
    await getPool().query("UPDATE oauth_tokens SET expires_at = now() - interval '1 second'");
    expect((await call('tools/list')).status).toBe(401);
  });

  it('a page on another site, or a name pointed at this computer, is refused', async () => {
    const own = getConfig().appUrl;
    expect((await call('tools/list', {}, { Origin: own })).status).toBe(200);
    for (const origin of [
      'https://evil.example',
      'null',
      'http://localhost:1',
      `${own}.evil.example`,
    ]) {
      expect((await call('tools/list', {}, { Origin: origin })).status, origin).toBe(403);
    }
    for (const host of ['evil.example', 'evil.example:3000', 'localhost.evil.example']) {
      expect((await call('tools/list', {}, { Host: host })).status, host).toBe(403);
    }
  });

  it('answers only POST, and only a body of a sensible size', async () => {
    const headers = {
      Authorization: `Bearer ${bearer}`,
      Host: new URL(getConfig().appUrl).host,
      Accept: 'text/event-stream',
    };
    expect((await GET(new Request(url('/mcp'), { headers }))).status).toBe(405);
    expect((await DELETE(new Request(url('/mcp'), { method: 'DELETE', headers }))).status).toBe(
      405,
    );
    const big = await call('tools/call', {
      name: 'save_reply_draft',
      arguments: { pitch_id: 1, body: 'x'.repeat(200_000) },
    });
    expect(big.status).toBe(413);
  });

  it('keeps no stream open', async () => {
    const answer = await call('subscriptions/listen', {
      notifications: { toolsListChanged: true },
    });
    expect(await answer.text()).toMatch(/limit reached|not found/i);
  });

  it('the kill switch turns all of it off', async () => {
    process.env.MCP_ENABLED = '0';
    resetConfig();
    const code = new URLSearchParams({ grant_type: 'refresh_token' });
    for (const answer of [
      await call('tools/list'),
      await GET(new Request(url('/mcp'))),
      await serverMetadata(),
      await resourceMetadata(),
      await token(form('/oauth/token', code)),
      await register(new Request(url('/oauth/register'), { method: 'POST', body: '{}' })),
    ]) {
      expect(answer.status).toBe(503);
    }
  });
});

describe('the discovery documents', () => {
  it('name this server, this address and what it supports', async () => {
    expect(await (await resourceMetadata()).json()).toEqual({
      resource: url('/mcp'),
      resource_name: 'Rolish',
      authorization_servers: [getConfig().appUrl],
      scopes_supported: ['rolish:read', 'rolish:draft'],
      bearer_methods_supported: ['header'],
    });
    expect(await (await serverMetadata()).json()).toEqual({
      issuer: getConfig().appUrl,
      authorization_endpoint: url('/oauth/authorize'),
      token_endpoint: url('/oauth/token'),
      registration_endpoint: url('/oauth/register'),
      revocation_endpoint: url('/oauth/revoke'),
      response_types_supported: ['code'],
      response_modes_supported: ['query'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      revocation_endpoint_auth_methods_supported: ['none'],
      scopes_supported: ['rolish:read', 'rolish:draft', 'offline_access'],
      client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true,
    });
  });
});

describe('registration, tokens and revocation over HTTP', () => {
  const post = (body: string, type = 'application/json') =>
    register(
      new Request(url('/oauth/register'), {
        method: 'POST',
        headers: { 'Content-Type': type },
        body,
      }),
    );

  it('registers a public app, whatever sign-in it asked for', async () => {
    const answer = await post(
      JSON.stringify({
        client_name: 'Test',
        redirect_uris: ['http://localhost/callback'],
        token_endpoint_auth_method: 'client_secret_post',
      }),
    );
    expect(answer.status).toBe(201);
    expect(answer.headers.get('cache-control')).toContain('no-store');
    const body = (await answer.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      client_name: 'Test',
      redirect_uris: ['http://localhost/callback'],
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
    });
    expect(body.client_id).toMatch(/^rolish_app_/);
    expect(body).not.toHaveProperty('client_secret');
  });

  it('refuses a registration it cannot read', async () => {
    for (const body of ['{', '[]', JSON.stringify({ client_name: 'x'.repeat(100_000) })]) {
      const answer = await post(body);
      expect(answer.status).toBe(400);
      expect(await answer.json()).toHaveProperty('error');
    }
  });

  it('exchanges a code once, and answers a second try in the words apps understand', async () => {
    const client = await registerApp();
    const code = await approvedCode(asha, client);
    const first = await token(form('/oauth/token', codeForm(client, code)));
    expect(first.status).toBe(200);
    expect(first.headers.get('cache-control')).toContain('no-store');
    expect(await first.json()).toMatchObject({ token_type: 'Bearer', expires_in: 1800 });
    const second = await token(form('/oauth/token', codeForm(client, code)));
    expect(second.status).toBe(400);
    expect(await second.json()).toMatchObject({ error: 'invalid_grant' });
  });

  it('reads only a form, and never a code from the address', async () => {
    const client = await registerApp();
    const code = await approvedCode(asha, client);
    const query = codeForm(client, code);
    const inAddress = new Request(url(`/oauth/token?${query}`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });
    expect((await token(inAddress)).status).toBe(400);
    const asJson = new Request(url('/oauth/token'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(query)),
    });
    expect((await token(asJson)).status).toBe(400);
  });

  it('ends a connection, and answers the same for a token it does not know', async () => {
    const tokens = await connect(asha);
    bearer = tokens.access_token;
    const end = (value: string) =>
      revoke(
        form('/oauth/revoke', new URLSearchParams({ token: value, client_id: tokens.client.key })),
      );
    expect((await end('unknown')).status).toBe(200);
    expect((await call('tools/list')).status).toBe(200);
    expect((await end(tokens.refresh_token)).status).toBe(200);
    expect((await call('tools/list')).status).toBe(401);
  });
});
