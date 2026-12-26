import { createHash, randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { DELETE as deleteSession } from '@/app/api/notetaker/v1/sessions/[sessionId]/route';
import { PUT as putChunk } from '@/app/api/notetaker/v1/sessions/[sessionId]/chunks/[track]/[seq]/route';
import { POST as finish } from '@/app/api/notetaker/v1/sessions/[sessionId]/finish/route';
import { POST as createSession } from '@/app/api/notetaker/v1/sessions/route';
import { GET as employerCheck } from '@/app/api/notetaker/v1/employer-check/route';
import { GET as interviews } from '@/app/api/notetaker/v1/interviews/route';
import { POST as pair } from '@/app/api/notetaker/v1/pair/route';
import { POST as revoke } from '@/app/api/notetaker/v1/token/revoke/route';
import {
  CHUNK_MIME,
  idempotencyKey,
  NOTICE_TEXT,
  type CreateSessionRequest,
  type Track,
} from '@/modules/notetaker/contract';

/**
 * The app's own route handlers behind a real HTTP server, so the extension's client can
 * talk to them over the network in a test. Nothing between the two is faked except Next's
 * routing, which the browser tests cover.
 */
type Handler = (request: Request, context: never) => Promise<Response>;
const ROUTES: [method: string, path: RegExp, handler: Handler][] = [
  ['POST', /^\/pair$/, pair as Handler],
  ['POST', /^\/token\/revoke$/, revoke as Handler],
  ['GET', /^\/interviews$/, interviews as Handler],
  ['GET', /^\/employer-check$/, employerCheck as Handler],
  ['POST', /^\/sessions$/, createSession as Handler],
  [
    'PUT',
    /^\/sessions\/(?<sessionId>[^/]+)\/chunks\/(?<track>[^/]+)\/(?<seq>[^/]+)$/,
    putChunk as Handler,
  ],
  ['POST', /^\/sessions\/(?<sessionId>[^/]+)\/finish$/, finish as Handler],
  ['DELETE', /^\/sessions\/(?<sessionId>[^/]+)$/, deleteSession as Handler],
];

export interface TestServer {
  origin: string;
  /** What our own proxy would say the caller's address is. */
  address: string;
  close(): Promise<void>;
}

const bodyOf = async (request: IncomingMessage) => {
  const parts: Buffer[] = [];
  for await (const part of request) parts.push(part as Buffer);
  return Buffer.concat(parts);
};

export async function startNotetakerServer(): Promise<TestServer> {
  const state: TestServer = { origin: '', address: '203.0.113.7', close: async () => undefined };
  const server = createServer((req, res) => {
    void (async () => {
      const url = new URL(req.url ?? '/', state.origin);
      const path = url.pathname.replace('/api/notetaker/v1', '');
      const body = await bodyOf(req);
      for (const [method, pattern, handler] of ROUTES) {
        const match = pattern.exec(path);
        if (req.method !== method || !match) continue;
        const headers = new Headers(req.headers as Record<string, string>);
        headers.set('x-forwarded-for', state.address);
        const request = new Request(url, {
          method,
          headers,
          ...(method === 'GET' ? {} : { body: new Uint8Array(body) }),
        });
        const params = Promise.resolve({ ...match.groups });
        const reply = await handler(request, { params } as never);
        res.writeHead(reply.status, Object.fromEntries(reply.headers));
        res.end(Buffer.from(await reply.arrayBuffer()));
        return;
      }
      res.writeHead(404).end();
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  state.origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  state.close = () =>
    new Promise((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    });
  return state;
}

export const sha256 = (value: Uint8Array | string) =>
  createHash('sha256').update(value).digest('hex');

export function sessionRequest(over: Partial<CreateSessionRequest> = {}): CreateSessionRequest {
  return {
    clientSessionId: randomUUID(),
    interviewId: null,
    mode: 'everyone',
    tracks: ['tab', 'mic'],
    consent: {
      noticeMode: 'told_participants',
      confirmedAt: '2026-12-26T10:00:00.000Z',
      noticeVersion: 1,
      noticeTextSha256: sha256(NOTICE_TEXT),
      noticeCopied: true,
      micOnlyBasis: null,
    },
    employerCheck: { result: 'no_known_rule', overrideConfirmedAt: null },
    platform: 'meet',
    mimeType: CHUNK_MIME,
    chunkSeconds: 30,
    extensionVersion: '0.1.0',
    startedAt: '2026-12-26T10:00:01.000Z',
    ...over,
  };
}

export const micOnly = (over: Partial<CreateSessionRequest> = {}): CreateSessionRequest =>
  sessionRequest({
    mode: 'mic_only',
    tracks: ['mic'],
    consent: { ...sessionRequest().consent, noticeMode: 'mic_only', micOnlyBasis: 'headphones' },
    ...over,
  });

/**
 * A made-up recording for the fake AI: the WebM marker, then what it should "hear", one
 * line per sentence as `start|end|words`. See `adapters/fakes/notetaker-responders.ts`.
 */
export function spokenAudio(lines: string[]): Uint8Array<ArrayBuffer> {
  const words = new TextEncoder().encode(lines.join('\n'));
  const bytes = new Uint8Array(4 + words.length);
  bytes.set([0x1a, 0x45, 0xdf, 0xa3]);
  bytes.set(words, 4);
  return bytes;
}

export function localChunk(
  sessionId: string,
  track: Track,
  seq: number,
  lines: string[] = [`0|5|${track} ${seq} said something here.`],
) {
  const bytes = spokenAudio(lines);
  return {
    sessionId,
    track,
    seq,
    startMs: seq * 30_000,
    durationMs: 30_000,
    sha256: sha256(bytes),
    bytes: bytes.buffer,
    key: idempotencyKey(sessionId, track, seq),
  };
}
