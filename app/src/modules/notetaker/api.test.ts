import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MemoryStorage } from '@/adapters/fakes/memory-storage';
import { resetConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import { resetPorts } from '@/ports/registry';
import { addOutsideInterview, removeOutsideInterview } from '@/modules/interviews';
import { setStage } from '@/modules/outreach';
import { resetDatabase } from '@/test/db';
import {
  localChunk,
  micOnly,
  sessionRequest,
  startNotetakerServer,
  type TestServer,
} from '@/test/notetaker';
import { sendPitch, setUpOutreachWorld, type OutreachWorld } from '@/test/outreach';
import { useTestPorts } from '@/test/ports';
import { createTestUser } from '@/test/users';
import { RolishApi } from '../../../../extension/src/api';
import { MemoryChunkStore } from '../../../../extension/src/chunk-store';
import { ChunkUploader } from '../../../../extension/src/uploader';
import { chunkPath, LIMITS, PATHS } from './contract';
import { listNotes } from './notes';
import { createPairingCode, listBrowsers, removeBrowser } from './pairing';
import { SESSIONS_PER_DAY, STORED_BYTES_LIMIT } from './limits';

/**
 * The contract, tested with the extension's own client over real HTTP against the app's
 * route handlers and a real database. If these pass, the two halves speak to each other.
 */

vi.mock('./employer-policy-list', () => ({
  EMPLOYER_POLICIES: [
    {
      names: ['Northwind Looms'],
      policy: 'forbids',
      summary: 'Fictional.',
      sourceUrl: 'https://northwind.example/ai',
      checkedOn: '2026-12-25',
    },
  ],
}));

let server: TestServer;
let storage: MemoryStorage;
let asha: number;
let ravi: number;

/** The extension's client, holding whatever token it is given. */
function client(token: string | null = null) {
  const held = { token };
  const api = new RolishApi({ origin: server.origin, getToken: async () => held.token });
  return Object.assign(api, { held });
}
async function paired(userId: number, label = 'Chrome on Mac') {
  const api = client();
  const { code } = await createPairingCode(userId);
  const reply = await api.pair(code, label);
  api.held.token = reply.token;
  return Object.assign(api, { reply });
}
const count = async (table: string) =>
  (await getPool().query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`)).rows[0]!.n;

beforeEach(async () => {
  process.env.TRUSTED_PROXY_HOPS = '1';
  resetConfig();
  await resetDatabase();
  ({ storage } = useTestPorts());
  server = await startNotetakerServer();
  asha = await createTestUser('asha');
  ravi = await createTestUser('ravi');
  await getPool().query(`UPDATE users SET display_name = 'Asha Sample' WHERE id = $1`, [asha]);
});
afterEach(async () => {
  await server.close();
  resetPorts();
  delete process.env.TRUSTED_PROXY_HOPS;
  delete process.env.INVITED_EMAILS;
  resetConfig();
});
afterAll(() => closeDb());

describe('pairing', () => {
  it('gives a token for a code, with the first name only', async () => {
    const { reply } = await paired(asha);
    expect(reply.accountLabel).toBe('Asha');
    expect(reply.token.length).toBeGreaterThanOrEqual(43);
    const days = (Date.parse(reply.expiresAt) - Date.now()) / 86_400_000;
    expect(Math.round(days)).toBe(LIMITS.tokenTtlDays);
    expect((await listBrowsers(asha)).map((row) => row.deviceLabel)).toEqual(['Chrome on Mac']);
  });

  it('names the account by an id that is the same for each browser and tells nothing', async () => {
    const one = (await paired(asha)).reply;
    const two = (await paired(asha, 'Edge on Mac')).reply;
    const other = (await paired(ravi)).reply;
    expect(two.accountId).toBe(one.accountId);
    expect(other.accountId).not.toBe(one.accountId);
    expect(one.accountId).toMatch(/^acc_[0-9a-f]{32}$/);
  });

  it('keeps neither the code nor the token, only hashes', async () => {
    const { code } = await createPairingCode(asha);
    const codes = JSON.stringify(
      (await getPool().query('SELECT * FROM notetaker_pairing_codes')).rows,
    );
    expect(codes).not.toContain(code);
    const { reply } = await paired(asha);
    const tokens = JSON.stringify((await getPool().query('SELECT * FROM notetaker_tokens')).rows);
    expect(tokens).not.toContain(reply.token);
  });

  it('burns a code after one use, when it is replaced, and after ten minutes', async () => {
    const first = await createPairingCode(asha);
    const second = await createPairingCode(asha);
    const api = client();
    await expect(api.pair(first.code, 'x')).rejects.toMatchObject({ code: 'pairing_code_invalid' });
    await api.pair(second.code, 'x');
    await expect(api.pair(second.code, 'x')).rejects.toMatchObject({
      code: 'pairing_code_invalid',
      status: 400,
    });
    const old = await createPairingCode(asha, { now: new Date(Date.now() - 601_000) });
    await expect(api.pair(old.code, 'x')).rejects.toMatchObject({ code: 'pairing_code_invalid' });
  });

  it('one code used twice at the same moment gives one token', async () => {
    const { code } = await createPairingCode(asha);
    const results = await Promise.allSettled([1, 2, 3, 4].map(() => client().pair(code, 'x')));
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(await count('notetaker_tokens')).toBe(1);
  });

  it('locks an address after five wrong codes, and only that address', async () => {
    const { code } = await createPairingCode(asha);
    const api = client();
    for (let i = 0; i < 5; i += 1) {
      await expect(api.pair('ZZZZZZZZ', 'x')).rejects.toMatchObject({
        code: 'pairing_code_invalid',
      });
    }
    await expect(api.pair(code, 'x')).rejects.toMatchObject({
      code: 'pairing_locked',
      status: 429,
    });
    server.address = '203.0.113.8';
    await expect(api.pair(code, 'x')).resolves.toMatchObject({ accountLabel: 'Asha' });
  });

  it('answers a malformed code with invalid_request', async () => {
    await expect(client().pair('0O1I', 'x')).rejects.toMatchObject({
      code: 'invalid_request',
      status: 400,
    });
  });
});

describe('the token', () => {
  it('is refused everywhere when missing, unknown, expired, revoked or its owner is gone', async () => {
    const { reply } = await paired(asha);
    const everywhere: [string, string][] = [
      ['POST', PATHS.revoke],
      ['GET', PATHS.interviews],
      ['GET', `${PATHS.employerCheck}?interviewId=int_1`],
      ['POST', PATHS.sessions],
      ['PUT', chunkPath('ses_1', 'mic', 0)],
      ['POST', `${PATHS.sessions}/ses_1/finish`],
      ['DELETE', `${PATHS.sessions}/ses_1`],
    ];
    const refused = async (authorization: string | null) => {
      for (const [method, path] of everywhere) {
        const response = await fetch(server.origin + path, {
          method,
          headers: authorization ? { authorization } : {},
        });
        expect(response.status, `${method} ${path}`).toBe(401);
        expect(await response.json()).toMatchObject({ error: { code: 'unauthorised' } });
      }
    };
    await refused(null);
    await refused(`Bearer ${'x'.repeat(43)}`);
    await refused(`Basic ${reply.token}`);
    await getPool().query(`UPDATE notetaker_tokens SET expires_at = now() - interval '1 second'`);
    await refused(`Bearer ${reply.token}`);
    await getPool().query(`UPDATE notetaker_tokens SET expires_at = now() + interval '1 day'`);
    process.env.INVITED_EMAILS = 'ravi@example.test';
    resetConfig();
    await refused(`Bearer ${reply.token}`);
    delete process.env.INVITED_EMAILS;
    resetConfig();
    await getPool().query('UPDATE users SET deleted_at = now() WHERE id = $1', [asha]);
    await refused(`Bearer ${reply.token}`);
  });

  it('is not a web session, and a web session is not a token', async () => {
    const { reply } = await paired(asha);
    const { getSessionUser, createSession } = await import('@/lib/auth/sessions');
    expect(await getSessionUser(reply.token)).toBeNull();
    const session = await createSession(asha);
    const cookie = typeof session === 'string' ? session : session.token;
    await expect(client(cookie).listInterviews()).rejects.toMatchObject({ code: 'unauthorised' });
    // A cookie does nothing here, however real it is.
    const response = await fetch(server.origin + PATHS.interviews, {
      headers: { cookie: `kaam_session=${cookie}; rolish_session=${cookie}` },
    });
    expect(response.status).toBe(401);
  });

  it('can be taken back by the extension and from the page, but not by someone else', async () => {
    const one = await paired(asha);
    await one.revoke();
    await expect(one.listInterviews()).rejects.toMatchObject({ code: 'unauthorised' });
    const two = await paired(asha);
    const id = (await listBrowsers(asha))[0]!.id;
    await expect(removeBrowser(ravi, id)).rejects.toMatchObject({ code: 'not_found' });
    await two.listInterviews();
    await removeBrowser(asha, id);
    await expect(two.listInterviews()).rejects.toMatchObject({ code: 'unauthorised' });
    expect(await listBrowsers(asha)).toEqual([]);
  });

  it('never belongs to a hiring account', async () => {
    const priya = await createTestUser('priya', 'hiring');
    await expect(createPairingCode(priya)).rejects.toMatchObject({ code: 'forbidden' });
    const { reply } = await paired(asha);
    await getPool().query('UPDATE notetaker_tokens SET user_id = $1', [priya]);
    await expect(client(reply.token).listInterviews()).rejects.toMatchObject({
      code: 'unauthorised',
    });
  });
});

describe('interviews and employers', () => {
  let world: OutreachWorld;
  beforeEach(async () => {
    world = await setUpOutreachWorld();
    ravi = await createTestUser('ravi');
  });

  it('lists a sent pitch, by name only, and drops it when it is closed', async () => {
    const api = await paired(world.asha);
    expect(await api.listInterviews()).toEqual([]);
    await sendPitch(world);
    const list = await api.listInterviews();
    expect(list).toHaveLength(1);
    expect(list[0]?.id).toBe(`int_${world.pitchId}`);
    expect(Object.keys(list[0]!).sort()).toEqual(['companyName', 'id', 'roleTitle']);
    await setStage(world.asha, world.pitchId, 'interview');
    expect(await api.listInterviews()).toHaveLength(1);
    await setStage(world.asha, world.pitchId, 'not_a_fit');
    expect(await api.listInterviews()).toEqual([]);
  });

  describe('booked interviews that were arranged elsewhere', () => {
    const DAY = 86_400_000;
    /** A time in India, in the form a date field gives it. */
    const inDays = (days: number) =>
      new Date(Date.now() + days * DAY + 5.5 * 3_600_000).toISOString().slice(0, 16);
    const add = async (input: object = {}, at = new Date()) =>
      (
        await addOutsideInterview(
          world.asha,
          {
            companyName: 'Orchard Labs (fictional)',
            roleTitle: 'Group Product Manager',
            startsAt: inDays(2),
            durationMinutes: 60,
            format: 'video',
            place: 'https://meet.example.test/private',
            attendees: '',
            note: '',
            ...input,
          },
          { now: at },
        )
      ).interviewId;

    it('can be chosen, and the recording shows the company and role', async () => {
      const api = await paired(world.asha);
      const booked = await add();
      const list = await api.listInterviews();
      expect(list).toEqual([
        {
          id: `booked_${booked}`,
          companyName: 'Orchard Labs (fictional)',
          roleTitle: 'Group Product Manager',
        },
      ]);
      expect((await api.employerCheck(list[0]!.id)).policy).toBe('no_known_rule');
      await api.createSession(sessionRequest({ interviewId: list[0]!.id }));
      expect(await listNotes(world.asha)).toMatchObject([
        {
          pitchId: null,
          companyName: 'Orchard Labs (fictional)',
          roleTitle: 'Group Product Manager',
        },
      ]);
      // Taken off the candidate's list: the recording stays, without the names.
      await removeOutsideInterview(world.asha, booked);
      expect(await api.listInterviews()).toEqual([]);
      expect(await listNotes(world.asha)).toMatchObject([{ companyName: null }]);
    });

    it('that belong to a pitch are offered once, as that pitch', async () => {
      const api = await paired(world.asha);
      await add({ pitchId: world.pitchId });
      expect((await api.listInterviews()).map((item) => item.id)).toEqual([`int_${world.pitchId}`]);
      await sendPitch(world);
      expect(await api.listInterviews()).toHaveLength(1);
      await api.createSession(sessionRequest({ interviewId: `int_${world.pitchId}` }));
      expect(await listNotes(world.asha, { pitchId: world.pitchId })).toHaveLength(1);
    });

    it('are left out a week after they took place, and are nobody else’s', async () => {
      const api = await paired(world.asha);
      const old = await add();
      await getPool().query(
        `UPDATE interviews SET starts_at = now() - interval '8 days',
           ends_at = now() - interval '8 days' + interval '1 hour' WHERE id = $1`,
        [old],
      );
      expect(await api.listInterviews()).toEqual([]);
      const interviewId = `booked_${await add()}`;
      const other = await paired(ravi);
      expect(await other.listInterviews()).toEqual([]);
      await expect(other.employerCheck(interviewId)).rejects.toMatchObject({ code: 'not_found' });
      await expect(other.createSession(sessionRequest({ interviewId }))).rejects.toMatchObject({
        code: 'not_found',
      });
    });
  });

  it('answers 404 for another candidate’s interview, everywhere it can be named', async () => {
    await sendPitch(world);
    const other = await paired(ravi);
    const interviewId = `int_${world.pitchId}`;
    expect(await other.listInterviews()).toEqual([]);
    await expect(other.employerCheck(interviewId)).rejects.toMatchObject({
      code: 'not_found',
      status: 404,
    });
    await expect(other.createSession(sessionRequest({ interviewId }))).rejects.toMatchObject({
      code: 'not_found',
    });
    await expect(other.employerCheck('nonsense')).rejects.toMatchObject({ code: 'not_found' });
  });

  it('decides again about the employer when a session is made', async () => {
    await sendPitch(world);
    const api = await paired(world.asha);
    const interviewId = `int_${world.pitchId}`;
    expect((await api.employerCheck(interviewId)).policy).toBe('no_known_rule');
    await getPool().query(
      `UPDATE companies SET name = 'Northwind Looms Pvt Ltd' WHERE id =
         (SELECT r.company_id FROM pitches p JOIN roles r ON r.id = p.role_id WHERE p.id = $1)`,
      [world.pitchId],
    );
    expect((await api.employerCheck(interviewId)).policy).toBe('forbids');
    await expect(api.createSession(sessionRequest({ interviewId }))).rejects.toMatchObject({
      code: 'employer_forbids',
      status: 409,
    });
    await api.createSession(
      sessionRequest({
        interviewId,
        employerCheck: { result: 'forbids', overrideConfirmedAt: '2026-12-26T10:00:00.000Z' },
      }),
    );
    const { rows } = await getPool().query(
      'SELECT employer_policy, employer_result, employer_override_at, pitch_id FROM notetaker_sessions',
    );
    expect(rows).toEqual([
      {
        employer_policy: 'forbids',
        employer_result: 'forbids',
        employer_override_at: new Date('2026-12-26T10:00:00.000Z'),
        pitch_id: world.pitchId,
      },
    ]);
  });
});

describe('creating a session', () => {
  it('stores the consent record unchanged, with the server’s own time', async () => {
    const api = await paired(asha);
    const request = sessionRequest();
    const reply = await api.createSession(request);
    expect(reply).toMatchObject({ maxChunkBytes: 5_242_880, maxChunksPerTrack: 480 });
    const { rows } = await getPool().query('SELECT * FROM notetaker_sessions');
    expect(rows[0]).toMatchObject({
      user_id: asha,
      consent_notice_mode: request.consent.noticeMode,
      consent_confirmed_at: new Date(request.consent.confirmedAt),
      consent_notice_version: 1,
      consent_notice_sha256: request.consent.noticeTextSha256,
      is_consent_notice_copied: true,
      status: 'recording',
    });
    expect(Date.now() - rows[0].consent_received_at.getTime()).toBeLessThan(60_000);
  });

  it('gives the same session for the same request, even at the same moment', async () => {
    const api = await paired(asha);
    const request = sessionRequest();
    const replies = await Promise.all([1, 2, 3].map(() => api.createSession(request)));
    expect(new Set(replies.map((reply) => reply.sessionId)).size).toBe(1);
    // Another candidate's identical id is a session of their own.
    const other = await (await paired(ravi)).createSession(request);
    expect(other.sessionId).not.toBe(replies[0]!.sessionId);
  });

  it('refuses a missing consent, an unknown notice, or the wrong version with consent_required', async () => {
    const api = await paired(asha);
    const good = sessionRequest();
    const bad: unknown[] = [
      { ...good, consent: undefined },
      { ...good, consent: { ...good.consent, noticeTextSha256: 'a'.repeat(64) } },
      { ...good, consent: { ...good.consent, noticeVersion: 9 } },
      // Tab audio without the candidate's word that the others were told.
      { ...good, consent: { ...good.consent, noticeMode: 'mic_only' } },
    ];
    for (const request of bad) {
      await expect(api.createSession(request as never)).rejects.toMatchObject({
        code: 'consent_required',
        status: 422,
      });
    }
    expect(await count('notetaker_sessions')).toBe(0);
  });

  it('takes "my voice only" with headphones or the others told, and keeps which', async () => {
    const api = await paired(asha);
    const consent = micOnly().consent;
    await expect(
      api.createSession(micOnly({ consent: { ...consent, micOnlyBasis: null } })),
    ).rejects.toMatchObject({ code: 'consent_required', status: 422 });
    await api.createSession(micOnly());
    await api.createSession(
      micOnly({ consent: { ...consent, micOnlyBasis: 'told_participants' } }),
    );
    await api.createSession(sessionRequest());
    const { rows } = await getPool().query(
      'SELECT mic_only_basis FROM notetaker_sessions ORDER BY id',
    );
    expect(rows.map((row) => row.mic_only_basis)).toEqual([
      'headphones',
      'told_participants',
      null,
    ]);
  });

  it('refuses a microphone-only session that lists the tab', async () => {
    const api = await paired(asha);
    await expect(api.createSession(micOnly({ tracks: ['tab', 'mic'] }))).rejects.toMatchObject({
      code: 'invalid_request',
    });
  });

  it('stops at the daily limit, which deleting does not give back', async () => {
    const api = await paired(asha);
    for (let i = 0; i < SESSIONS_PER_DAY; i += 1) {
      const { sessionId } = await api.createSession(sessionRequest());
      if (i < 3) await api.deleteSession(sessionId);
    }
    await expect(api.createSession(sessionRequest())).rejects.toMatchObject({
      code: 'rate_limited',
      status: 429,
    });
  });
});

describe('chunks', () => {
  let api: Awaited<ReturnType<typeof paired>>;
  let sessionId: string;
  beforeEach(async () => {
    api = await paired(asha);
    ({ sessionId } = await api.createSession(sessionRequest()));
  });

  const raw = (
    path: string,
    over: { headers?: Record<string, string>; body?: BodyInit | null; seq?: number } = {},
  ) => {
    const chunk = localChunk(sessionId, 'mic', over.seq ?? 0);
    return fetch(server.origin + path, {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${api.held.token}`,
        'content-type': 'audio/webm;codecs=opus',
        'idempotency-key': chunk.key,
        'x-chunk-start-ms': '0',
        'x-chunk-duration-ms': '30000',
        'x-chunk-sha256': chunk.sha256,
        ...over.headers,
      },
      body: over.body === undefined ? chunk.bytes : over.body,
    });
  };
  const codeOf = async (response: Response) => [
    response.status,
    ((await response.json()) as { error: { code: string } }).error.code,
  ];

  it('stores the bytes privately before answering, once', async () => {
    const chunk = localChunk(sessionId, 'tab', 0);
    expect(await api.uploadChunk(chunk)).toEqual({ received: true, duplicate: false });
    expect(await api.uploadChunk(chunk)).toEqual({ received: true, duplicate: true });
    expect(storage.files.size).toBe(1);
    const [key, bytes] = [...storage.files][0]!;
    expect(key).toMatch(/^notetaker\/\d+\//);
    expect(Buffer.from(bytes).equals(Buffer.from(chunk.bytes))).toBe(true);
  });

  it('takes the same piece many times at once and keeps one', async () => {
    const chunk = localChunk(sessionId, 'tab', 0);
    const replies = await Promise.all([1, 2, 3, 4, 5].map(() => api.uploadChunk(chunk)));
    expect(replies.every((reply) => reply.received)).toBe(true);
    expect(await count('notetaker_chunks')).toBe(1);
    expect(storage.files.size).toBe(1);
  });

  it('refuses different bytes under the same number', async () => {
    await api.uploadChunk(localChunk(sessionId, 'tab', 0));
    await expect(
      api.uploadChunk(localChunk(sessionId, 'tab', 0, ['0|5|Something else.'])),
    ).rejects.toMatchObject({ code: 'chunk_conflict', status: 409 });
  });

  it('does not depend on the order, and the extension’s uploader empties its store', async () => {
    const store = new MemoryChunkStore();
    for (const seq of [2, 0, 1]) {
      await store.put(localChunk(sessionId, 'mic', seq));
      await store.put(localChunk(sessionId, 'tab', seq));
    }
    await api.uploadChunk(localChunk(sessionId, 'tab', 2));
    const uploader = new ChunkUploader({ store, api, sleep: async () => undefined });
    uploader.resume();
    await uploader.whenIdle();
    expect(uploader.stats()).toMatchObject({ confirmed: 6, lost: [] });
    expect(await store.list()).toEqual([]);
    expect(await count('notetaker_chunks')).toBe(6);
  });

  it('checks the key, the hash, the body, the type and the length', async () => {
    const path = chunkPath(sessionId, 'mic', 0);
    const cases: { headers?: Record<string, string>; body?: null }[] = [
      { headers: { 'idempotency-key': `${sessionId}:mic:1` } },
      { headers: { 'x-chunk-sha256': 'b'.repeat(64) } },
      { headers: { 'content-type': 'audio/ogg' } },
      { headers: { 'x-chunk-duration-ms': '120001' } },
      { body: null },
    ];
    for (const over of cases) {
      expect(await codeOf(await raw(path, over))).toEqual([400, 'invalid_request']);
    }
    expect(
      await codeOf(await raw(chunkPath(sessionId, 'mic', 0).replace('/mic/', '/both/'))),
    ).toEqual([400, 'invalid_request']);
    expect(storage.files.size).toBe(0);
  });

  it('refuses a piece over 5 MB and a number past the limit', async () => {
    const path = chunkPath(sessionId, 'mic', 0);
    const big = await raw(path, { body: new Uint8Array(LIMITS.maxChunkBytes + 1) });
    expect(await codeOf(big)).toEqual([413, 'chunk_too_large']);
    const late = await raw(chunkPath(sessionId, 'mic', 480), {
      headers: { 'idempotency-key': `${sessionId}:mic:480` },
    });
    expect(await codeOf(late)).toEqual([409, 'limit_reached']);
  });

  it('refuses the tab in a microphone-only session', async () => {
    const { sessionId: own } = await api.createSession(micOnly());
    await expect(api.uploadChunk(localChunk(own, 'tab', 0))).rejects.toMatchObject({
      code: 'invalid_request',
      status: 400,
    });
    await api.uploadChunk(localChunk(own, 'mic', 0));
  });

  it('asks the extension to wait when too much audio is already held', async () => {
    await api.uploadChunk(localChunk(sessionId, 'tab', 0));
    await getPool().query('UPDATE notetaker_chunks SET byte_size = $1', [STORED_BYTES_LIMIT]);
    await expect(api.uploadChunk(localChunk(sessionId, 'tab', 1))).rejects.toMatchObject({
      code: 'rate_limited',
      retryable: true,
    });
  });

  it('answers 500 and keeps nothing as stored when the file cannot be written', async () => {
    const put = vi.spyOn(storage, 'put').mockRejectedValueOnce(new Error('disk full'));
    const chunk = localChunk(sessionId, 'tab', 0);
    await expect(api.uploadChunk(chunk)).rejects.toMatchObject({
      code: 'server_error',
      status: 500,
    });
    put.mockRestore();
    expect(await api.uploadChunk(chunk)).toEqual({ received: true, duplicate: false });
  });

  it('answers 404 to every call about another candidate’s session', async () => {
    const other = await paired(ravi);
    await expect(other.uploadChunk(localChunk(sessionId, 'mic', 0))).rejects.toMatchObject({
      code: 'not_found',
      status: 404,
    });
    await expect(
      other.finishSession(sessionId, {
        endedAt: '2026-12-26T10:30:00.000Z',
        reason: 'stopped',
        tracks: [{ track: 'mic', chunkCount: 0, lostSeqs: [] }],
      }),
    ).rejects.toMatchObject({ code: 'not_found' });
    await expect(other.deleteSession(sessionId)).rejects.toMatchObject({ code: 'not_found' });
    expect(await count('notetaker_sessions')).toBe(1);
  });
});

describe('finish and delete', () => {
  const ending = (tab: number, mic: number) => ({
    endedAt: '2026-12-26T10:30:00.000Z',
    reason: 'stopped' as const,
    tracks: [
      { track: 'tab' as const, chunkCount: tab, lostSeqs: [] },
      { track: 'mic' as const, chunkCount: mic, lostSeqs: [] },
    ],
  });

  it('names what is missing, answers the same twice, and queues the work once', async () => {
    const api = await paired(asha);
    const { sessionId } = await api.createSession(sessionRequest());
    await api.uploadChunk(localChunk(sessionId, 'tab', 0));
    await api.uploadChunk(localChunk(sessionId, 'tab', 2));
    await api.uploadChunk(localChunk(sessionId, 'mic', 0));
    const reply = await api.finishSession(sessionId, ending(3, 2));
    expect(reply).toEqual({
      status: 'incomplete',
      missing: [
        { track: 'tab', seq: 1 },
        { track: 'mic', seq: 1 },
      ],
    });
    expect(await api.finishSession(sessionId, ending(3, 2))).toEqual(reply);
    const { rows } = await getPool().query(`SELECT payload FROM jobs WHERE kind LIKE 'notetaker%'`);
    expect(rows).toEqual([{ payload: { sessionId: Number(sessionId.slice(4)) } }]);
    await expect(api.uploadChunk(localChunk(sessionId, 'tab', 1))).rejects.toMatchObject({
      code: 'session_closed',
      status: 409,
    });
    expect(storage.files.size).toBe(3);
  });

  it('says processing when everything arrived', async () => {
    const api = await paired(asha);
    const { sessionId } = await api.createSession(sessionRequest());
    await api.uploadChunk(localChunk(sessionId, 'tab', 0));
    await api.uploadChunk(localChunk(sessionId, 'mic', 0));
    expect(await api.finishSession(sessionId, ending(1, 1))).toEqual({
      status: 'processing',
      missing: [],
    });
  });

  it('refuses a finish that names the tab in a microphone-only session', async () => {
    const api = await paired(asha);
    const { sessionId } = await api.createSession(micOnly());
    await expect(api.finishSession(sessionId, ending(1, 1))).rejects.toMatchObject({
      code: 'invalid_request',
    });
  });

  it('deletes everything at once, and again without complaint', async () => {
    const api = await paired(asha);
    const { sessionId } = await api.createSession(sessionRequest());
    await api.uploadChunk(localChunk(sessionId, 'tab', 0));
    expect(await api.deleteSession(sessionId)).toEqual({ deleted: true });
    expect(storage.files.size).toBe(0);
    for (const table of ['sessions', 'chunks', 'segments', 'points']) {
      expect(await count(`notetaker_${table}`), table).toBe(0);
    }
    // The contract allows 200 or 404 for one that is gone; the extension takes both as done.
    await expect(api.deleteSession(sessionId)).rejects.toMatchObject({ code: 'not_found' });
    await expect(api.uploadChunk(localChunk(sessionId, 'tab', 1))).rejects.toMatchObject({
      code: 'not_found',
    });
  });
});
