import type { z } from 'zod';
import type { LocalChunk } from './chunk-store';
import {
  CHUNK_MIME,
  chunkPath,
  chunkResponseSchema,
  createSessionResponseSchema,
  deleteSessionResponseSchema,
  employerCheckResponseSchema,
  errorResponseSchema,
  finishResponseSchema,
  idempotencyKey,
  interviewsResponseSchema,
  pairResponseSchema,
  PATHS,
  revokeResponseSchema,
  type ChunkResponse,
  type CreateSessionRequest,
  type CreateSessionResponse,
  type EmployerCheckResponse,
  type ErrorCode,
  type FinishRequest,
  type FinishResponse,
  type Interview,
  type PairResponse,
} from './contract';

export type ApiErrorCode = ErrorCode | 'network' | 'bad_response';

export class ApiError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    readonly status: number,
    message: string = code,
  ) {
    super(message);
    this.name = 'ApiError';
  }
  /** Worth trying again later: the network failed, or the server was busy or broken. */
  get retryable(): boolean {
    return this.code === 'network' || this.code === 'rate_limited' || this.status >= 500;
  }
}

export interface RolishApiOptions {
  /** The one place this extension talks to, e.g. `https://rolish.example`. */
  origin: string;
  getToken: () => Promise<string | null>;
  fetch?: typeof fetch;
}

const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** The only code in the extension that makes network requests. */
export class RolishApi {
  private readonly origin: string;
  private readonly getToken: () => Promise<string | null>;
  private readonly fetchImpl: typeof fetch;

  constructor(options: RolishApiOptions) {
    const parsed = new URL(options.origin);
    if (!['https:', 'http:'].includes(parsed.protocol) || parsed.origin !== options.origin) {
      throw new Error('The Rolish origin must be a plain http(s) origin with no path.');
    }
    this.origin = parsed.origin;
    this.getToken = options.getToken;
    this.fetchImpl = options.fetch ?? ((input, init) => fetch(input, init));
  }

  async pair(code: string, deviceLabel: string): Promise<PairResponse> {
    return this.call('POST', PATHS.pair, pairResponseSchema, {
      json: { code, deviceLabel },
      auth: false,
    });
  }

  async revoke(): Promise<void> {
    await this.call('POST', PATHS.revoke, revokeResponseSchema, {});
  }

  async listInterviews(): Promise<Interview[]> {
    return (await this.call('GET', PATHS.interviews, interviewsResponseSchema, {})).interviews;
  }

  async employerCheck(interviewId: string): Promise<EmployerCheckResponse> {
    return this.call(
      'GET',
      `${PATHS.employerCheck}?interviewId=${safeId(interviewId)}`,
      employerCheckResponseSchema,
      {},
    );
  }

  async createSession(request: CreateSessionRequest): Promise<CreateSessionResponse> {
    return this.call('POST', PATHS.sessions, createSessionResponseSchema, { json: request });
  }

  async uploadChunk(chunk: LocalChunk): Promise<ChunkResponse> {
    return this.call(
      'PUT',
      chunkPath(safeId(chunk.sessionId), chunk.track, chunk.seq),
      chunkResponseSchema,
      {
        body: chunk.bytes,
        headers: {
          'Content-Type': CHUNK_MIME,
          'Idempotency-Key': idempotencyKey(chunk.sessionId, chunk.track, chunk.seq),
          'X-Chunk-Start-Ms': String(Math.round(chunk.startMs)),
          'X-Chunk-Duration-Ms': String(Math.max(1, Math.round(chunk.durationMs))),
          'X-Chunk-Sha256': chunk.sha256,
        },
      },
    );
  }

  async finishSession(sessionId: string, request: FinishRequest): Promise<FinishResponse> {
    return this.call(
      'POST',
      `${PATHS.sessions}/${safeId(sessionId)}/finish`,
      finishResponseSchema,
      { json: request },
    );
  }

  async deleteSession(sessionId: string): Promise<{ deleted: true }> {
    return this.call(
      'DELETE',
      `${PATHS.sessions}/${safeId(sessionId)}`,
      deleteSessionResponseSchema,
      {},
    );
  }

  private async call<S extends z.ZodType>(
    method: string,
    path: string,
    schema: S,
    opts: { json?: unknown; body?: ArrayBuffer; headers?: Record<string, string>; auth?: boolean },
  ): Promise<z.infer<S>> {
    const url = new URL(path, this.origin);
    if (url.origin !== this.origin)
      throw new ApiError('invalid_request', 0, 'Refusing to call another origin.');

    const headers: Record<string, string> = { Accept: 'application/json', ...opts.headers };
    if (opts.auth !== false) {
      const token = await this.getToken();
      if (!token) throw new ApiError('unauthorised', 401, 'Not connected to Rolish.');
      headers.Authorization = `Bearer ${token}`;
    }
    if (opts.json !== undefined) headers['Content-Type'] = 'application/json';

    let response: Response;
    try {
      response = await this.fetchImpl(url.toString(), {
        method,
        headers,
        body: opts.json !== undefined ? JSON.stringify(opts.json) : opts.body,
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
      });
    } catch {
      throw new ApiError('network', 0, 'Could not reach Rolish.');
    }

    let data: unknown;
    try {
      data = await response.json();
    } catch {
      data = undefined;
    }

    if (!response.ok) {
      const parsed = errorResponseSchema.safeParse(data);
      if (parsed.success)
        throw new ApiError(parsed.data.error.code, response.status, parsed.data.error.message);
      throw new ApiError(response.status >= 500 ? 'server_error' : 'bad_response', response.status);
    }
    const parsed = schema.safeParse(data);
    if (!parsed.success)
      throw new ApiError(
        'bad_response',
        response.status,
        'Rolish sent a reply this version cannot read.',
      );
    return parsed.data;
  }
}

function safeId(value: string): string {
  if (!SAFE_ID.test(value)) throw new ApiError('invalid_request', 0, 'Not a valid id.');
  return value;
}
