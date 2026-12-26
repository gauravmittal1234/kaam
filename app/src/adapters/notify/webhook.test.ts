import { describe, expect, it } from 'vitest';
import { NoticeInDoubt } from '@/ports/notify';
import { WebhookNotify } from './webhook';

const NOTICE = {
  channel: 'email' as const,
  to: 'asha.demo@example.test',
  subject: 'Your Rolish sign-in code',
  body: 'Your Rolish sign-in code is 1234 5678.',
};
const SECRET = 'w'.repeat(32);

function recorder(response: () => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return response();
  }) as typeof fetch;
  return { calls, fetchFn };
}

describe('WebhookNotify', () => {
  it('posts the notice as JSON with the shared secret in a header, never in the URL', async () => {
    const { calls, fetchFn } = recorder(() => new Response(null, { status: 204 }));
    const notify = new WebhookNotify({
      url: 'https://relay.example.test/notices',
      secret: SECRET,
      fetch: fetchFn,
    });
    await notify.send(NOTICE);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe('https://relay.example.test/notices');
    expect(calls[0]?.url).not.toContain(SECRET);
    const headers = new Headers(calls[0]?.init.headers);
    expect(headers.get('authorization')).toBe(`Bearer ${SECRET}`);
    expect(headers.get('content-type')).toBe('application/json');
    expect(calls[0]?.init.method).toBe('POST');
    expect(calls[0]?.init.redirect).toBe('error');
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual(NOTICE);
  });

  it('fails when the relay does not accept the notice, without repeating its contents', async () => {
    const { fetchFn } = recorder(() => new Response(`echo: ${NOTICE.body}`, { status: 500 }));
    const notify = new WebhookNotify({
      url: 'https://relay.example.test/n',
      secret: SECRET,
      fetch: fetchFn,
    });
    const error = await notify.send(NOTICE).catch((caught: unknown) => caught as Error);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toMatch(/status 500/);
    expect((error as Error).message).not.toContain('1234');
    expect((error as Error).message).not.toContain('asha');
    expect((error as Error).message).not.toContain(SECRET);
  });

  it('fails cleanly when the relay cannot be reached or is too slow', async () => {
    const down = new WebhookNotify({
      url: 'https://relay.example.test/n',
      secret: SECRET,
      fetch: (async () => {
        throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } });
      }) as typeof fetch,
    });
    await expect(down.send(NOTICE)).rejects.toThrow(/could not be reached/);

    const slow = new WebhookNotify({
      url: 'https://relay.example.test/n',
      secret: SECRET,
      timeoutMs: 20,
      fetch: ((_url: unknown, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        })) as typeof fetch,
    });
    await expect(slow.send(NOTICE)).rejects.toThrow(/did not answer/);
  });

  it('says whether the notice may have gone out all the same', async () => {
    const failing = (cause?: { code: string }) =>
      new WebhookNotify({
        url: 'https://relay.example.test/n',
        secret: SECRET,
        fetch: (async () => {
          throw new TypeError('fetch failed', { cause });
        }) as typeof fetch,
      })
        .send(NOTICE)
        .catch((error: unknown) => error);
    for (const code of ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT']) {
      expect(await failing({ code }), code).not.toBeInstanceOf(NoticeInDoubt);
    }
    expect(await failing({ code: 'ECONNRESET' })).toBeInstanceOf(NoticeInDoubt);
    expect(await failing()).toBeInstanceOf(NoticeInDoubt);
    // The relay answered that it did not take it.
    const { fetchFn } = recorder(() => new Response(null, { status: 503 }));
    const refused = new WebhookNotify({
      url: 'https://relay.example.test/n',
      secret: SECRET,
      fetch: fetchFn,
    });
    expect(await refused.send(NOTICE).catch((error: unknown) => error)).not.toBeInstanceOf(
      NoticeInDoubt,
    );
  });
});
