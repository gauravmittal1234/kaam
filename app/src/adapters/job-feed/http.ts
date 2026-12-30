import { JobFeedError, type BoardStamp, type FeedResult } from '@/ports/job-feed';

export { JobFeedError };

/** Says what is calling and why. Carries no person's name, address or machine name. */
export const FEED_USER_AGENT =
  'RolishJobFeedSync/0.1 (reads public job boards; job-search product)';

export const DEFAULT_FEED_TIMEOUT_MS = 20_000;
export const DEFAULT_FEED_RETRIES = 2;
/** Larger than any board seen so far (the biggest was about 12 MB). */
export const DEFAULT_FEED_MAX_BYTES = 40 * 1024 * 1024;

export interface FetchFeedOptions {
  fetch?: typeof globalThis.fetch;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
  /** Extra attempts after the first, for 429, 5xx and network errors only. */
  retries?: number;
  maxBytes?: number;
  signal?: AbortSignal;
  /** Ask only for what changed since the answer that carried this. */
  stamp?: BoardStamp | null;
}

export const UNCHANGED: FeedResult = { roles: [], skipped: 0, isUnchanged: true };
export type FeedAnswer =
  { isUnchanged: true } | { isUnchanged: false; body: unknown; stamp: BoardStamp | undefined };

/** Longer than any seen, and what the table can hold. */
const MAX_STAMP = 500;
const stampPart = (value: string | null): string | null =>
  value && value.length <= MAX_STAMP && /^[\u0020-\u007e]+$/.test(value) ? value : null;
function stampOf(headers: Headers): BoardStamp | undefined {
  const stamp = {
    etag: stampPart(headers.get('etag')),
    lastModified: stampPart(headers.get('last-modified')),
  };
  return stamp.etag || stamp.lastModified ? stamp : undefined;
}

export const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

class Retryable extends Error {
  constructor(readonly failure: JobFeedError) {
    super(failure.message);
  }
}

/**
 * The body as text, counted in bytes as it arrives. Reading stops, and the connection is
 * dropped, as soon as it is past the limit: a body is never held whole before it is
 * measured, whatever length it declared and however it was compressed on the way.
 */
async function readBounded(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let received = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new JobFeedError('invalid_response', 'The job board response is too large.');
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

async function attempt(url: string, options: FetchFeedOptions): Promise<FeedAnswer> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_FEED_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? DEFAULT_FEED_MAX_BYTES;
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = options.signal ? AbortSignal.any([timeout, options.signal]) : timeout;
  let response: Response;
  let body: string;
  const { etag, lastModified } = options.stamp ?? {};
  try {
    response = await (options.fetch ?? globalThis.fetch)(url, {
      method: 'GET',
      headers: {
        'User-Agent': FEED_USER_AGENT,
        Accept: 'application/json',
        ...(etag ? { 'If-None-Match': etag } : {}),
        // A server that has both goes by the first.
        ...(lastModified ? { 'If-Modified-Since': lastModified } : {}),
      },
      redirect: 'follow',
      signal,
    });
    if (response.status === 304 && (etag || lastModified)) return { isUnchanged: true };
    if (response.status === 404) {
      throw new JobFeedError('not_found', 'The job board was not found.', 404);
    }
    if (response.status === 429 || response.status >= 500) {
      throw new Retryable(
        new JobFeedError(
          'unavailable',
          `The job board answered ${response.status}.`,
          response.status,
        ),
      );
    }
    if (!response.ok) {
      throw new JobFeedError(
        'rejected',
        `The job board answered ${response.status}.`,
        response.status,
      );
    }
    const declared = Number(response.headers.get('content-length') ?? '0');
    if (declared > maxBytes) {
      throw new JobFeedError('invalid_response', 'The job board response is too large.');
    }
    body = await readBounded(response, maxBytes);
  } catch (error) {
    if (error instanceof JobFeedError || error instanceof Retryable) throw error;
    if (options.signal?.aborted)
      throw new JobFeedError('timeout', 'Reading the job board was stopped.');
    if (timeout.aborted) {
      throw new JobFeedError(
        'timeout',
        `The job board did not answer in ${Math.round(timeoutMs / 1000)} s.`,
      );
    }
    throw new Retryable(new JobFeedError('unavailable', 'The job board could not be reached.'));
  }
  try {
    return {
      isUnchanged: false,
      body: JSON.parse(body) as unknown,
      stamp: stampOf(response.headers),
    };
  } catch {
    throw new JobFeedError('invalid_response', 'The job board did not answer with JSON.');
  }
}

/** GET a public feed as JSON: time limit, bounded retries, size limit. */
export async function fetchFeedJson(url: string, options: FetchFeedOptions = {}): Promise<unknown> {
  const answer = await fetchFeed(url, { ...options, stamp: null });
  return answer.isUnchanged ? null : answer.body;
}

/** The same, for a board that may answer "nothing changed since `stamp`". */
export async function fetchFeed(url: string, options: FetchFeedOptions = {}): Promise<FeedAnswer> {
  const retries = options.retries ?? DEFAULT_FEED_RETRIES;
  const sleep = options.sleep ?? realSleep;
  for (let tries = 0; ; tries += 1) {
    try {
      return await attempt(url, options);
    } catch (error) {
      if (!(error instanceof Retryable)) throw error;
      if (tries >= retries) throw error.failure;
      await sleep(1000 * 2 ** tries);
    }
  }
}
