import {
  chunkResponseSchema,
  CHUNK_MIME,
  createSessionResponseSchema,
  errorResponseSchema,
  finishResponseSchema,
  idempotencyKey,
  TRACKS,
  type ErrorCode,
  type FinishRequest,
} from '../contract';
import { PAGE_API, type MarkInput, type PageSessionRequest } from '../page-contract';
import type { KeptPiece, KeptSession, RecordingStore } from './store';

/** Sending what a page recorded. Every request is safe to repeat. */

export class SendError extends Error {
  constructor(
    readonly code: ErrorCode | 'network',
    message: string,
  ) {
    super(message);
    this.name = 'SendError';
  }
  /** It may work later as it is. */
  get isPassing() {
    return ['network', 'server_error', 'rate_limited'].includes(this.code);
  }
}

export async function sha256Hex(bytes: BufferSource): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...hash].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Long enough for a piece on a slow phone line, short enough not to hang on a dead one. */
const PATIENCE_MS = 45_000;

async function call(method: string, path: string, init: RequestInit): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`${PAGE_API}${path}`, {
      ...init,
      method,
      credentials: 'same-origin',
      signal: AbortSignal.timeout(PATIENCE_MS),
    });
  } catch {
    throw new SendError('network', 'Rolish could not be reached. Check your connection.');
  }
  const body: unknown = await response.json().catch(() => null);
  if (response.ok) return body;
  const refused = errorResponseSchema.safeParse(body);
  if (refused.success) throw new SendError(refused.data.error.code, refused.data.error.message);
  throw new SendError(response.status >= 500 ? 'server_error' : 'invalid_request', 'Refused.');
}
const sendJson = (method: string, path: string, body: unknown) =>
  call(method, path, {
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  });

export interface Api {
  create(request: PageSessionRequest): Promise<string>;
  piece(session: KeptSession, piece: KeptPiece): Promise<void>;
  mark(sessionId: string, mark: MarkInput): Promise<void>;
  finish(sessionId: string, request: FinishRequest): Promise<void>;
  remove(sessionId: string): Promise<void>;
}

export const api: Api = {
  async create(request) {
    const answer = await sendJson('POST', '/sessions', request);
    return createSessionResponseSchema.parse(answer).sessionId;
  },
  async piece({ sessionId }, { track, seq, startMs, durationMs, bytes }) {
    const answer = await call('PUT', `/sessions/${sessionId}/chunks/${track}/${seq}`, {
      body: bytes,
      headers: {
        'content-type': CHUNK_MIME,
        'idempotency-key': idempotencyKey(sessionId, track, seq),
        'x-chunk-start-ms': String(Math.round(startMs)),
        'x-chunk-duration-ms': String(Math.max(1, Math.round(durationMs))),
        'x-chunk-sha256': await sha256Hex(bytes),
      },
    });
    chunkResponseSchema.parse(answer);
  },
  async mark(sessionId, { clientMarkId, atMs, text }) {
    await sendJson('POST', `/sessions/${sessionId}/marks`, { clientMarkId, atMs, text });
  },
  async finish(sessionId, request) {
    finishResponseSchema.parse(await sendJson('POST', `/sessions/${sessionId}/finish`, request));
  },
  async remove(sessionId) {
    await call('DELETE', `/sessions/${sessionId}`, {});
  },
};

/** 1 s, 2 s, 4 s and so on up to half a minute, a quarter up or down. */
export const waitFor = (attempt: number, random: () => number = Math.random) =>
  Math.round(Math.min(30_000, 1000 * 2 ** Math.min(attempt - 1, 10)) * (0.75 + random() * 0.5));

export type SendState = 'sending' | 'offline' | 'signed_out' | 'done';

export interface SenderOptions {
  store: RecordingStore;
  api: Api;
  person: number;
  onChange: (state: SendState, waiting: number) => void;
  /** This recording is on the server from start to end. */
  onFinished: (session: KeptSession) => void;
  wait?: (ms: number) => Promise<void>;
}

/**
 * Sends everything kept for one person, in order: the pieces, the notes, then the end. A piece
 * the server will never take is counted as lost, and shows as a gap in the transcript.
 */
export class Sender {
  private isRunning = false;
  private isAgain = false;
  private wake: () => void = () => undefined;

  constructor(private readonly options: SenderOptions) {}

  /** Something new is there, or the connection came back. Safe to call at any time. */
  poke(): void {
    this.wake();
    if (this.isRunning) {
      this.isAgain = true;
      return;
    }
    this.isRunning = true;
    void this.run().finally(() => {
      this.isRunning = false;
      if (this.isAgain) this.poke();
    });
  }

  private async run(): Promise<void> {
    let attempt = 0;
    for (;;) {
      this.isAgain = false;
      try {
        await this.pass();
        return;
      } catch (error) {
        if (error instanceof SendError && error.code === 'unauthorised') {
          this.options.onChange('signed_out', await this.waiting());
          return;
        }
        attempt += 1;
        this.options.onChange('offline', await this.waiting());
        const wait =
          this.options.wait ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
        await Promise.race([
          wait(waitFor(attempt)),
          new Promise<void>((done) => (this.wake = done)),
        ]);
      }
    }
  }

  private async waiting(): Promise<number> {
    const { store, person } = this.options;
    let count = 0;
    for (const session of await store.sessions(person)) {
      count += (await store.pieces(session.clientSessionId)).filter((p) => !p.isGrowing).length;
    }
    return count;
  }

  private async pass(): Promise<void> {
    const { store, person, api: to } = this.options;
    for (const session of await store.sessions(person)) {
      const id = session.clientSessionId;
      for (const piece of await store.pieces(id)) {
        // Of a recording that is over, nothing grows any more.
        if (piece.isGrowing && !session.finish) continue;
        this.options.onChange('sending', await this.waiting());
        if (!(await this.take(() => to.piece(session, piece)))) {
          await store.change(id, ({ lost }) => ({
            lost: [...lost, { track: piece.track, seq: piece.seq }],
          }));
        }
        await store.deletePiece(piece.key);
      }
      for (const mark of await store.marks(id)) {
        await this.take(() => to.mark(session.sessionId, mark));
        await store.deleteMark(mark.clientMarkId);
      }
      const last = (await store.sessions(person)).find((each) => each.clientSessionId === id);
      const end = last?.finish;
      if (!last || !end) continue;
      // A piece that came in meanwhile goes first.
      if ((await store.pieces(id)).length > 0) {
        this.isAgain = true;
        continue;
      }
      const tracks = TRACKS.filter((track) => last.counts[track] !== undefined).map((track) => ({
        track,
        chunkCount: last.counts[track] ?? 0,
        lostSeqs: last.lost.filter((each) => each.track === track).map((each) => each.seq),
      }));
      await this.take(() =>
        to.finish(last.sessionId, {
          ...end,
          tracks: tracks.length > 0 ? tracks : [{ track: 'mic', chunkCount: 0, lostSeqs: [] }],
        }),
      );
      await store.forget(id);
      this.options.onFinished(last);
    }
    this.options.onChange('done', await this.waiting());
  }

  /** False when the server will never take it. What may pass is thrown, to be tried again. */
  private async take(send: () => Promise<void>): Promise<boolean> {
    try {
      await send();
      return true;
    } catch (error) {
      if (!(error instanceof SendError)) throw error;
      if (error.isPassing || error.code === 'unauthorised') throw error;
      return false;
    }
  }
}
