/**
 * A stand-in for the Rolish server. Used ONLY by tests. It keeps everything in memory, follows
 * API_CONTRACT.md, and validates every request with the contract schemas.
 */
import { createHash, randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  API_PREFIX,
  chunkHeadersSchema,
  chunkParamsSchema,
  createSessionRequestSchema,
  finishRequestSchema,
  idempotencyKey,
  LIMITS,
  NOTICE_TEXT,
  pairRequestSchema,
  PAGES,
  PATHS,
  type CreateSessionRequest,
  type ErrorCode,
  type FinishRequest,
  type Interview,
  type Track,
} from '../src/contract';

export interface StoredChunk {
  track: Track;
  seq: number;
  sha256: string;
  bytes: Buffer;
  startMs: number;
  durationMs: number;
}

export interface MockSession {
  id: string;
  /** The account that made it. For anyone else it does not exist. */
  accountId: string;
  request: CreateSessionRequest;
  chunks: Map<string, StoredChunk>;
  /** Order in which chunks were first stored. */
  arrivals: string[];
  finished: FinishRequest | null;
  deleted: boolean;
}

export interface MockServerOptions {
  pairingCodes?: Record<string, string>;
  interviews?: Interview[];
  forbiddingInterviewIds?: string[];
  maxChunkBytes?: number;
  /** A fixed port (the browser smoke test needs one). Default: any free port. */
  port?: number;
  /** Manual testing only: codes can be used more than once. */
  reusableCodes?: boolean;
  /** Called after every API reply, e.g. to print a log line. Never receives bodies or tokens. */
  onReply?: (line: { method: string; path: string; status: number }) => void;
  /** Called when a new chunk is stored. */
  onChunk?: (sessionId: string, chunk: StoredChunk) => void;
}

export interface MockServer {
  origin: string;
  sessions: Map<string, MockSession>;
  tokens: Set<string>;
  requests: { method: string; path: string }[];
  /** The next `count` chunk uploads answer with this status without storing anything. */
  failChunks(count: number, status: number, code?: ErrorCode): void;
  /** The next `count` chunk uploads are stored, then the connection is cut before the reply. */
  storeThenDrop(count: number): void;
  /** The next "create session" is refused with these words. */
  refuseSession(status: number, code: ErrorCode, message: string): void;
  /** Make the employer check fail with a 500. */
  breakEmployerCheck(): void;
  close(): Promise<void>;
}

const NOTICE_HASH = createHash('sha256').update(NOTICE_TEXT, 'utf8').digest('hex');

export async function startMockServer(options: MockServerOptions = {}): Promise<MockServer> {
  const codes = new Map(Object.entries(options.pairingCodes ?? {}));
  const interviews = options.interviews ?? [];
  const forbidding = new Set(options.forbiddingInterviewIds ?? []);
  const maxChunkBytes = options.maxChunkBytes ?? LIMITS.maxChunkBytes;
  const sessions = new Map<string, MockSession>();
  const tokens = new Set<string>();
  const accounts = new Map<string, string>();
  const requests: { method: string; path: string }[] = [];
  let failing: { count: number; status: number; code: ErrorCode } = {
    count: 0,
    status: 500,
    code: 'server_error',
  };
  let dropping = 0;
  let employerBroken = false;
  let refusal: { status: number; code: ErrorCode; message: string } | null = null;
  let nextSession = 101;

  const json = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  const fail = (res: ServerResponse, status: number, code: ErrorCode) =>
    json(res, status, { error: { code, message: code.replaceAll('_', ' ') } });
  const html = (res: ServerResponse, body: string) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Rolish (test)</title></head><body>${body}</body></html>`,
    );
  };
  const readBody = (req: IncomingMessage) =>
    new Promise<Buffer>((resolve, reject) => {
      const parts: Buffer[] = [];
      req.on('data', (c: Buffer) => parts.push(c));
      req.on('end', () => resolve(Buffer.concat(parts)));
      req.on('error', reject);
    });
  const readJson = async (req: IncomingMessage): Promise<unknown> => {
    try {
      return JSON.parse((await readBody(req)).toString('utf8'));
    } catch {
      return undefined;
    }
  };
  /** The account a request speaks for, or null. */
  const accountOf = (req: IncomingMessage) => {
    const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1] ?? '';
    return tokens.has(token) ? (accounts.get(token) ?? null) : null;
  };

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://mock');
    const path = url.pathname;
    const method = req.method ?? 'GET';
    requests.push({ method, path });

    // Pages used by the browser smoke test.
    if (method === 'GET' && path === '/call')
      return html(res, '<h1>Practice call</h1><p>A page standing in for a call.</p>');
    if (method === 'GET' && path === PAGES.connect)
      return html(res, '<h1>Connect the notetaker</h1>');
    if (method === 'GET' && path === PAGES.notes) return html(res, '<h1>Interview notes</h1>');

    if (!path.startsWith(API_PREFIX)) return fail(res, 404, 'not_found');

    if (method === 'POST' && path === PATHS.pair) {
      const parsed = pairRequestSchema.safeParse(await readJson(req));
      if (!parsed.success) return fail(res, 400, 'invalid_request');
      const label = codes.get(parsed.data.code);
      if (!label) return fail(res, 400, 'pairing_code_invalid');
      if (!options.reusableCodes) codes.delete(parsed.data.code); // single use
      const token = randomBytes(32).toString('base64url');
      const accountId = `acc_${createHash('sha256').update(label).digest('hex').slice(0, 24)}`;
      tokens.add(token);
      accounts.set(token, accountId);
      return json(res, 200, {
        token,
        tokenId: `tok_${tokens.size}`,
        expiresAt: new Date(Date.now() + LIMITS.tokenTtlDays * 86_400_000).toISOString(),
        accountLabel: label,
        accountId,
      });
    }

    const accountId = accountOf(req);
    if (accountId === null) return fail(res, 401, 'unauthorised');

    if (method === 'POST' && path === PATHS.revoke) {
      tokens.delete((req.headers.authorization ?? '').slice(7));
      return json(res, 200, { revoked: true });
    }

    if (method === 'GET' && path === PATHS.interviews) return json(res, 200, { interviews });

    if (method === 'GET' && path === PATHS.employerCheck) {
      if (employerBroken) return fail(res, 500, 'server_error');
      const interview = interviews.find((i) => i.id === url.searchParams.get('interviewId'));
      if (!interview) return fail(res, 404, 'not_found');
      return json(res, 200, {
        policy: forbidding.has(interview.id) ? 'forbids' : 'no_known_rule',
        companyName: interview.companyName,
      });
    }

    if (method === 'POST' && path === PATHS.sessions) {
      const body = await readJson(req);
      if (refusal) {
        const { status, code, message } = refusal;
        refusal = null;
        return json(res, status, { error: { code, message } });
      }
      const parsed = createSessionRequestSchema.safeParse(body);
      if (!parsed.success) {
        const noConsent = parsed.error.issues.some((i) => i.path[0] === 'consent');
        return noConsent ? fail(res, 422, 'consent_required') : fail(res, 400, 'invalid_request');
      }
      const r = parsed.data;
      if (r.consent.noticeTextSha256 !== NOTICE_HASH) return fail(res, 422, 'consent_required');
      if (r.interviewId !== null && !interviews.some((i) => i.id === r.interviewId))
        return fail(res, 404, 'not_found');
      if (
        r.interviewId !== null &&
        forbidding.has(r.interviewId) &&
        r.employerCheck.overrideConfirmedAt === null
      ) {
        return fail(res, 409, 'employer_forbids');
      }
      let session = [...sessions.values()].find(
        (s) => s.accountId === accountId && s.request.clientSessionId === r.clientSessionId,
      );
      if (!session) {
        session = {
          id: `ses_${nextSession++}`,
          accountId,
          request: r,
          chunks: new Map(),
          arrivals: [],
          finished: null,
          deleted: false,
        };
        sessions.set(session.id, session);
      }
      return json(res, 200, {
        sessionId: session.id,
        maxChunkBytes,
        maxChunksPerTrack: LIMITS.maxChunksPerTrack,
      });
    }

    const chunkMatch = path.match(new RegExp(`^${PATHS.sessions}/([^/]+)/chunks/([^/]+)/([^/]+)$`));
    if (method === 'PUT' && chunkMatch) {
      const params = chunkParamsSchema.safeParse({
        sessionId: chunkMatch[1],
        track: chunkMatch[2],
        seq: chunkMatch[3],
      });
      const headers = chunkHeadersSchema.safeParse(req.headers);
      const bytes = await readBody(req);
      if (failing.count > 0) {
        failing.count -= 1;
        return fail(res, failing.status, failing.code);
      }
      if (!params.success || !headers.success) return fail(res, 400, 'invalid_request');
      const session = sessions.get(params.data.sessionId);
      if (!session || session.deleted || session.accountId !== accountId)
        return fail(res, 404, 'not_found');
      if (session.finished) return fail(res, 409, 'session_closed');
      const { track, seq } = params.data;
      if (!session.request.tracks.includes(track)) return fail(res, 400, 'invalid_request');
      const key = idempotencyKey(session.id, track, seq);
      if (headers.data['idempotency-key'] !== key) return fail(res, 400, 'invalid_request');
      if (bytes.length > maxChunkBytes) return fail(res, 413, 'chunk_too_large');
      const sha = createHash('sha256').update(bytes).digest('hex');
      if (bytes.length === 0 || sha !== headers.data['x-chunk-sha256'])
        return fail(res, 400, 'invalid_request');
      const existing = session.chunks.get(key);
      if (existing && existing.sha256 !== sha) return fail(res, 409, 'chunk_conflict');
      if (!existing) {
        const stored: StoredChunk = {
          track,
          seq,
          sha256: sha,
          bytes,
          startMs: headers.data['x-chunk-start-ms'],
          durationMs: headers.data['x-chunk-duration-ms'],
        };
        session.chunks.set(key, stored);
        session.arrivals.push(key);
        options.onChunk?.(session.id, stored);
      }
      if (dropping > 0) {
        dropping -= 1;
        res.destroy();
        return;
      }
      return json(res, 200, { received: true, duplicate: Boolean(existing) });
    }

    const sessionMatch = path.match(new RegExp(`^${PATHS.sessions}/([^/]+)(/finish)?$`));
    if (sessionMatch) {
      const session = sessions.get(sessionMatch[1] ?? '');
      if (!session || session.deleted || session.accountId !== accountId)
        return fail(res, 404, 'not_found');
      if (method === 'POST' && sessionMatch[2]) {
        const parsed = finishRequestSchema.safeParse(await readJson(req));
        if (!parsed.success) return fail(res, 400, 'invalid_request');
        session.finished = parsed.data;
        const missing: { track: Track; seq: number }[] = [];
        for (const t of parsed.data.tracks) {
          for (let seq = 0; seq < t.chunkCount; seq++) {
            if (!session.chunks.has(idempotencyKey(session.id, t.track, seq)))
              missing.push({ track: t.track, seq });
          }
        }
        return json(res, 200, { status: missing.length ? 'incomplete' : 'processing', missing });
      }
      if (method === 'DELETE' && !sessionMatch[2]) {
        session.deleted = true;
        session.chunks.clear();
        return json(res, 200, { deleted: true });
      }
    }

    return fail(res, 404, 'not_found');
  }

  const server: Server = createServer((req, res) => {
    res.on('finish', () =>
      options.onReply?.({
        method: req.method ?? '',
        path: (req.url ?? '').split('?')[0] ?? '',
        status: res.statusCode,
      }),
    );
    handle(req, res).catch(() => {
      if (!res.headersSent) fail(res, 500, 'server_error');
    });
  });
  await new Promise<void>((resolve) => server.listen(options.port ?? 0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  return {
    origin: `http://127.0.0.1:${port}`,
    sessions,
    tokens,
    requests,
    failChunks(count, status, code = 'server_error') {
      failing = { count, status, code };
    },
    storeThenDrop(count) {
      dropping = count;
    },
    refuseSession(status, code, message) {
      refusal = { status, code, message };
    },
    breakEmployerCheck() {
      employerBroken = true;
    },
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
