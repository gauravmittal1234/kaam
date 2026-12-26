import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ApiError, RolishApi } from '../src/api';
import {
  ACCOUNT_LABEL,
  chunk,
  FORBIDDING_ID,
  INTERVIEWS,
  PAIRING_CODE,
  sessionRequest,
} from './fixtures';
import { startMockServer, type MockServer } from './mock-server';

let server: MockServer;
let token: string | null;
let api: RolishApi;

beforeEach(async () => {
  server = await startMockServer({
    pairingCodes: { [PAIRING_CODE]: ACCOUNT_LABEL },
    interviews: INTERVIEWS,
    forbiddingInterviewIds: [FORBIDDING_ID],
  });
  token = null;
  api = new RolishApi({ origin: server.origin, getToken: async () => token });
});
afterEach(() => server.close());

async function pair() {
  const r = await api.pair(PAIRING_CODE, 'Chrome on Mac');
  token = r.token;
  return r;
}

describe('pairing', () => {
  it('exchanges a pairing code for a token and a label', async () => {
    const r = await pair();
    expect(r.accountLabel).toBe(ACCOUNT_LABEL);
    expect(server.tokens.has(r.token)).toBe(true);
  });

  it('reports a wrong code with its error code', async () => {
    await expect(api.pair('ZZZZZZZZ', 'x')).rejects.toMatchObject({
      code: 'pairing_code_invalid',
      status: 400,
    });
  });

  it('cannot use a code twice', async () => {
    await pair();
    await expect(api.pair(PAIRING_CODE, 'x')).rejects.toMatchObject({
      code: 'pairing_code_invalid',
    });
  });

  it('revoking makes the token useless', async () => {
    await pair();
    await api.revoke();
    await expect(api.listInterviews()).rejects.toMatchObject({ code: 'unauthorised', status: 401 });
  });
});

describe('authorised calls', () => {
  it('refuses to call without a token, before any request is made', async () => {
    const before = server.requests.length;
    await expect(api.listInterviews()).rejects.toMatchObject({ code: 'unauthorised' });
    expect(server.requests.length).toBe(before);
  });

  it('lists interviews by name', async () => {
    await pair();
    expect(await api.listInterviews()).toEqual(INTERVIEWS);
  });

  it('reports an employer that forbids notetakers', async () => {
    await pair();
    expect(await api.employerCheck(FORBIDDING_ID)).toEqual({
      policy: 'forbids',
      companyName: 'Northwind Looms',
    });
    expect((await api.employerCheck('int_101')).policy).toBe('no_known_rule');
  });

  it('creates a session and stores the consent record', async () => {
    await pair();
    const req = sessionRequest();
    const r = await api.createSession(req);
    expect(server.sessions.get(r.sessionId)?.request.consent).toEqual(req.consent);
  });

  it('is refused by the server when the employer forbids and no override is sent', async () => {
    await pair();
    await expect(
      api.createSession(
        sessionRequest({
          interviewId: FORBIDDING_ID,
          employerCheck: { result: 'no_known_rule', overrideConfirmedAt: null },
        }),
      ),
    ).rejects.toMatchObject({ code: 'employer_forbids', status: 409 });
  });

  it('uploads a chunk, finishes and deletes', async () => {
    await pair();
    const { sessionId } = await api.createSession(sessionRequest());
    expect(await api.uploadChunk(chunk(sessionId, 'tab', 0))).toEqual({
      received: true,
      duplicate: false,
    });
    expect(await api.uploadChunk(chunk(sessionId, 'tab', 0))).toEqual({
      received: true,
      duplicate: true,
    });
    const fin = await api.finishSession(sessionId, {
      endedAt: '2026-12-26T10:30:00.000Z',
      reason: 'stopped',
      tracks: [
        { track: 'tab', chunkCount: 1, lostSeqs: [] },
        { track: 'mic', chunkCount: 1, lostSeqs: [] },
      ],
    });
    expect(fin).toEqual({ status: 'incomplete', missing: [{ track: 'mic', seq: 0 }] });
    expect(await api.deleteSession(sessionId)).toEqual({ deleted: true });
    expect(server.sessions.get(sessionId)?.chunks.size).toBe(0);
  });
});

describe('safety of the client', () => {
  it('only ever calls the configured origin, without cookies and without following redirects', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const spy: typeof fetch = async (input, init) => {
      calls.push({ url: String(input), init: init ?? {} });
      return new Response(JSON.stringify({ interviews: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    const a = new RolishApi({
      origin: 'https://rolish.example',
      getToken: async () => 't'.repeat(43),
      fetch: spy,
    });
    await a.listInterviews();
    await a.employerCheck('int_1').catch(() => undefined);
    expect(calls.length).toBe(2);
    for (const c of calls) {
      expect(new URL(c.url).origin).toBe('https://rolish.example');
      expect(c.init.credentials).toBe('omit');
      expect(c.init.redirect).toBe('error');
    }
  });

  it('refuses an id that would escape the path', async () => {
    const a = new RolishApi({
      origin: 'https://rolish.example',
      getToken: async () => 't',
      fetch: async () => new Response('{}'),
    });
    await expect(a.deleteSession('../../evil')).rejects.toBeInstanceOf(ApiError);
    await expect(a.employerCheck('x&y=1')).rejects.toBeInstanceOf(ApiError);
  });

  it('refuses to be built with something that is not a plain origin', () => {
    expect(
      () => new RolishApi({ origin: 'https://rolish.example/path', getToken: async () => null }),
    ).toThrow();
    expect(
      () => new RolishApi({ origin: 'ftp://rolish.example', getToken: async () => null }),
    ).toThrow();
  });

  it('treats a reply of the wrong shape as an error, not as data', async () => {
    const a = new RolishApi({
      origin: 'https://rolish.example',
      getToken: async () => 't',
      fetch: async () => new Response(JSON.stringify({ interviews: [{ id: 5 }] }), { status: 200 }),
    });
    await expect(a.listInterviews()).rejects.toMatchObject({ code: 'bad_response' });
  });

  it('reports a dead connection as a network error', async () => {
    const a = new RolishApi({
      origin: 'https://rolish.example',
      getToken: async () => 't',
      fetch: async () => {
        throw new TypeError('fetch failed');
      },
    });
    await expect(a.listInterviews()).rejects.toMatchObject({ code: 'network', retryable: true });
  });

  it('never puts the token in the address', async () => {
    await pair();
    await api.listInterviews();
    expect(server.requests.every((r) => !r.path.includes(token ?? 'none'))).toBe(true);
  });
});
