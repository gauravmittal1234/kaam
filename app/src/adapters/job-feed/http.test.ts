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
});
