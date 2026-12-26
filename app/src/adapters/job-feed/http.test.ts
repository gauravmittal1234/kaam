import { describe, expect, it } from 'vitest';
import { FEED_USER_AGENT, JobFeedError, fetchFeedJson } from './http';

const ok = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
const noWait = async () => undefined;

describe('fetchFeedJson', () => {
  it('sends a descriptive User-Agent with no personal details and returns the JSON', async () => {
    const seen: Request[] = [];
    const body = await fetchFeedJson('https://feeds.example.test/a', {
      fetch: async (input, init) => {
        seen.push(new Request(input as string, init));
        return ok({ jobs: [] });
      },
      sleep: noWait,
    });
    expect(body).toEqual({ jobs: [] });
    const agent = seen[0]?.headers.get('user-agent') ?? '';
    expect(agent).toBe(FEED_USER_AGENT);
    expect(agent).not.toMatch(/@|macbook|localhost/i);
    expect(seen[0]?.headers.get('accept')).toBe('application/json');
  });

  it('retries 429 and 5xx a bounded number of times, then gives up', async () => {
    let calls = 0;
    const flaky = async () => {
      calls += 1;
      return calls < 3 ? new Response('busy', { status: 503 }) : ok({ ok: true });
    };
    expect(
      await fetchFeedJson('https://feeds.example.test/a', { fetch: flaky, sleep: noWait }),
    ).toEqual({ ok: true });
    expect(calls).toBe(3);

    calls = 0;
    const down = async () => {
      calls += 1;
      return new Response('no', { status: 429 });
    };
    await expect(
      fetchFeedJson('https://feeds.example.test/a', { fetch: down, sleep: noWait }),
    ).rejects.toMatchObject({ name: 'JobFeedError', kind: 'unavailable' });
    expect(calls).toBe(3);
  });

  it('does not retry a missing board', async () => {
    let calls = 0;
    const missing = async () => {
      calls += 1;
      return new Response('{}', { status: 404 });
    };
    await expect(
      fetchFeedJson('https://feeds.example.test/a', { fetch: missing, sleep: noWait }),
    ).rejects.toMatchObject({ kind: 'not_found', status: 404 });
    expect(calls).toBe(1);
  });

  it('gives up on a response that takes too long', async () => {
    const slow = (_input: unknown, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      });
    await expect(
      fetchFeedJson('https://feeds.example.test/a', {
        fetch: slow,
        sleep: noWait,
        timeoutMs: 20,
        retries: 0,
      }),
    ).rejects.toMatchObject({ kind: 'timeout' });
  });

  it('reports a body that is not JSON, and refuses an oversized one', async () => {
    await expect(
      fetchFeedJson('https://feeds.example.test/a', {
        fetch: async () => new Response('<html>', { status: 200 }),
        sleep: noWait,
      }),
    ).rejects.toMatchObject({ kind: 'invalid_response' });
    await expect(
      fetchFeedJson('https://feeds.example.test/a', {
        fetch: async () => ok({ big: 'x'.repeat(2000) }),
        sleep: noWait,
        maxBytes: 1000,
      }),
    ).rejects.toBeInstanceOf(JobFeedError);
  });

  it('stops reading a body once it is past the limit, whatever length it declared', async () => {
    let pulled = 0;
    let cancelled = false;
    const block = new Uint8Array(64 * 1024).fill(0x20);
    const endless = () =>
      new Response(
        new ReadableStream<Uint8Array>({
          pull(controller) {
            pulled += 1;
            controller.enqueue(block);
          },
          cancel() {
            cancelled = true;
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    await expect(
      fetchFeedJson('https://feeds.example.test/a', {
        fetch: async () => endless(),
        sleep: noWait,
        maxBytes: 1_000_000,
        timeoutMs: 5000,
      }),
    ).rejects.toMatchObject({
      kind: 'invalid_response',
      message: 'The job board response is too large.',
    });
    // About a megabyte was taken, not whatever the other side cared to send.
    expect(pulled).toBeLessThan(40);
    expect(cancelled).toBe(true);
  });

  it('counts bytes, not characters, and reads text that is split across chunks', async () => {
    const text = JSON.stringify({ name: 'नमस्ते ₹' });
    const bytes = new TextEncoder().encode(text);
    const inPieces = () =>
      new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            // Cut in the middle of a character.
            controller.enqueue(bytes.slice(0, 11));
            controller.enqueue(bytes.slice(11));
            controller.close();
          },
        }),
        { status: 200 },
      );
    expect(
      await fetchFeedJson('https://feeds.example.test/a', { fetch: async () => inPieces() }),
    ).toEqual({ name: 'नमस्ते ₹' });
    expect(bytes.length).toBeGreaterThan(text.length);
    await expect(
      fetchFeedJson('https://feeds.example.test/a', {
        fetch: async () => inPieces(),
        maxBytes: text.length,
      }),
    ).rejects.toMatchObject({ message: 'The job board response is too large.' });
  });
});
