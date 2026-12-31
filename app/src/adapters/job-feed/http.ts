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
  /** 401 and 403 mean "not for you": the board is left alone from then on. */
  isStrict?: boolean;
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
 * The body as text, piece by piece, counted in bytes as it arrives. Reading stops, and the connection is
 * dropped, as soon as it is past the limit: a body is never held whole before it is
 * measured, whatever length it declared and however it was compressed on the way.
 */
async function readBounded(
  response: Response,
  maxBytes: number,
  onText: (text: string) => void,
): Promise<void> {
  if (!response.body) return;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new JobFeedError('invalid_response', 'The job board response is too large.');
    }
    onText(decoder.decode(value, { stream: true }));
  }
  onText(decoder.decode());
}

const WALL_BYTES = 100_000;
const WALL =
  /captcha|security check|enable javascript and cookies|cf-challenge|challenge-platform|just a moment|access denied|are you a (?:human|robot)/i;

const refusal = (status?: number) =>
  new JobFeedError('refused', 'The job board shows a page to keep programs out.', status);

const NO_PAGE = /\/40[13](?!\d)/;

/** A page that asks "are you a person?" where data should be. */
export function assertNotAWall(start: string): void {
  if (/^\s*<(?:!doctype html|html)/i.test(start) && WALL.test(start)) throw refusal();
}

/** Such a page often comes with 429 or 503: it is a "no", not a "later". */
async function isWall(response: Response): Promise<boolean> {
  if (response.headers.get('cf-mitigated') === 'challenge') return true;
  if (!/html/i.test(response.headers.get('content-type') ?? '')) return false;
  let start = '';
  await readBounded(response, WALL_BYTES, (text) => (start += text)).catch(() => undefined);
  return WALL.test(start);
}

type Got = { isUnchanged: true } | { isUnchanged: false; stamp: BoardStamp | undefined };

/** One request. The body goes to `onText` as it comes. */
async function attempt(
  url: string,
  options: FetchFeedOptions,
  accept: string,
  onText: (text: string) => void,
): Promise<Got> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_FEED_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? DEFAULT_FEED_MAX_BYTES;
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = options.signal ? AbortSignal.any([timeout, options.signal]) : timeout;
  const { etag, lastModified } = options.stamp ?? {};
  try {
    const response = await (options.fetch ?? globalThis.fetch)(url, {
      method: 'GET',
      headers: {
        'User-Agent': FEED_USER_AGENT,
        Accept: accept,
        ...(etag ? { 'If-None-Match': etag } : {}),
        // A server that has both goes by the first.
        ...(lastModified ? { 'If-Modified-Since': lastModified } : {}),
      },
      redirect: 'follow',
      signal,
    });
    const { status } = response;
    const says = `The job board answered ${status}.`;
    if (status === 304 && (etag || lastModified)) return { isUnchanged: true };
    // Some sites say no by leading to a page named 403 that itself answers 200.
    if (options.isStrict && response.redirected && NO_PAGE.test(new URL(response.url).pathname))
      throw refusal();
    if (status === 404) throw new JobFeedError('not_found', 'The job board was not found.', 404);
    if (options.isStrict && (status === 401 || status === 403)) {
      throw new JobFeedError('refused', says, status);
    }
    if (options.isStrict && (status === 429 || status === 503) && (await isWall(response))) {
      throw refusal(status);
    }
    if (options.isStrict && status === 429) throw new JobFeedError('busy', says, status);
    if (status === 429 || status >= 500) {
      throw new Retryable(new JobFeedError('unavailable', says, status));
    }
    if (!response.ok) throw new JobFeedError('rejected', says, status);
    const declared = Number(response.headers.get('content-length') ?? '0');
    if (declared > maxBytes) {
      throw new JobFeedError('invalid_response', 'The job board response is too large.');
    }
    await readBounded(response, maxBytes, onText);
    return { isUnchanged: false, stamp: stampOf(response.headers) };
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
}

async function withRetries<Answer>(
  options: FetchFeedOptions,
  once: () => Promise<Answer>,
): Promise<Answer> {
  const retries = options.retries ?? DEFAULT_FEED_RETRIES;
  const sleep = options.sleep ?? realSleep;
  for (let tries = 0; ; tries += 1) {
    try {
      return await once();
    } catch (error) {
      if (!(error instanceof Retryable)) throw error;
      if (tries >= retries) throw error.failure;
      await sleep(1000 * 2 ** tries);
    }
  }
}

/** GET a page as text, in one piece. */
export async function fetchText(url: string, options: FetchFeedOptions = {}): Promise<string> {
  return withRetries(options, async () => {
    let text = '';
    await attempt(url, options, '*/*', (piece) => (text += piece));
    if (options.isStrict) assertNotAWall(text.slice(0, WALL_BYTES));
    return text;
  });
}

/**
 * GET something too large to hold. `reader` is made anew for each try, so that a broken
 * connection does not leave half of the last one behind.
 */
export async function fetchPieces<Reader extends { take: (text: string) => void }>(
  url: string,
  options: FetchFeedOptions,
  makeReader: () => Reader,
): Promise<Reader> {
  return withRetries(options, async () => {
    const reader = makeReader();
    await attempt(url, options, 'application/xml, text/xml', (piece) => reader.take(piece));
    return reader;
  });
}

/** GET a public feed as JSON: time limit, bounded retries, size limit. */
export async function fetchFeedJson(url: string, options: FetchFeedOptions = {}): Promise<unknown> {
  const answer = await fetchFeed(url, { ...options, stamp: null });
  return answer.isUnchanged ? null : answer.body;
}

/** The same, for a board that may answer "nothing changed since `stamp`". */
export async function fetchFeed(url: string, options: FetchFeedOptions = {}): Promise<FeedAnswer> {
  return withRetries(options, async () => {
    let text = '';
    const got = await attempt(url, options, 'application/json', (piece) => (text += piece));
    if (got.isUnchanged) return got;
    try {
      return { ...got, body: JSON.parse(text) as unknown };
    } catch {
      if (options.isStrict) assertNotAWall(text.slice(0, 20_000));
      throw new JobFeedError('invalid_response', 'The job board did not answer with JSON.');
    }
  });
}
