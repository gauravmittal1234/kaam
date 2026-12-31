import { describe, expect, it } from 'vitest';
import { NoticeInDoubt } from '@/ports/notify';
import { ResendNotify } from './resend';

const NOTICE = {
  channel: 'email' as const,
  to: 'asha.demo@example.test',
  subject: 'Your Rolish\r\nsign-in code',
  body: 'Your Rolish sign-in code is 1234 5678.',
};
const KEY = 're_test_not_a_real_key';
const FROM = 'Rolish <hello@mail.rolish.example>';

type Answer = Response | Error;
const refused = (status: number, name?: string) =>
  Response.json({ statusCode: status, name, message: `about ${NOTICE.to}` }, { status });
const lost = (code?: string) =>
  new TypeError('fetch failed', { cause: code ? { code } : undefined });

/** Gives each answer in turn, and the last one from then on. */
function resend(...answers: (() => Answer)[]) {
  const calls: { url: string; init: RequestInit; headers: Headers }[] = [];
  const fetchFn = (async (url: string | URL | Request, init: RequestInit = {}) => {
    calls.push({ url: String(url), init, headers: new Headers(init.headers) });
    const answer = answers[Math.min(calls.length, answers.length) - 1]?.();
    if (!answer || answer instanceof Error) throw answer;
    return answer;
  }) as typeof fetch;
  const notify = new ResendNotify({ apiKey: KEY, from: FROM, retryDelayMs: 0, fetch: fetchFn });
  return {
    calls,
    problem: () =>
      notify.send(NOTICE).then(
        () => null,
        (error: Error) => error,
      ),
  };
}
const accepted = () => Response.json({ id: 'one' });

describe('ResendNotify', () => {
  it('sends nothing to the address of an account that is closed or set aside', async () => {
    let tries = 0;
    const fetchFn = (async () => {
      tries += 1;
      throw new Error('Nothing should be sent.');
    }) as typeof fetch;
    const notify = new ResendNotify({ apiKey: KEY, from: FROM, fetch: fetchFn });
    await notify.send({ ...NOTICE, to: 'held-100@account.invalid' });
    expect(tries).toBe(0);
  });

  it('sends the notice as plain text, with the key in a header and never in the address', async () => {
    const { calls, problem } = resend(accepted);
    expect(await problem()).toBeNull();
    expect(calls).toHaveLength(1);
    const { url, init, headers } = calls[0]!;
    expect(url).toBe('https://api.resend.com/emails');
    expect(init).toMatchObject({ method: 'POST', redirect: 'error' });
    expect(headers.get('authorization')).toBe(`Bearer ${KEY}`);
    expect(headers.get('user-agent')).toBe('Rolish/1.0');
    expect(JSON.parse(String(init.body))).toEqual({
      from: FROM,
      to: [NOTICE.to],
      subject: 'Your Rolish sign-in code',
      text: NOTICE.body,
    });
  });

  it('tries again with the same one-time key, so nobody gets the same email twice', async () => {
    const { calls, problem } = resend(
      () => lost(),
      () => refused(500, 'application_error'),
      accepted,
    );
    expect(await problem()).toBeNull();
    const keys = calls.map((call) => call.headers.get('idempotency-key'));
    expect(keys).toHaveLength(3);
    expect(new Set(keys).size).toBe(1);
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('uses another key for another notice, also when the words are the same', async () => {
    const { calls, problem } = resend(accepted);
    await problem();
    await problem();
    expect(new Set(calls.map((call) => call.headers.get('idempotency-key'))).size).toBe(2);
  });

  it('gives up after three tries, and says whether the email may have gone out', async () => {
    for (const [answer, inDoubt] of [
      [() => lost(), true],
      [() => lost('ECONNRESET'), true],
      [() => refused(503, 'service_unavailable'), true],
      [() => refused(409, 'concurrent_idempotent_requests'), true],
      [() => lost('ENOTFOUND'), false],
      [() => refused(429, 'rate_limit_exceeded'), false],
    ] as const) {
      const { calls, problem } = resend(answer);
      const error = await problem();
      expect(calls).toHaveLength(3);
      expect(error, error?.message).toBeInstanceOf(Error);
      expect(error instanceof NoticeInDoubt, error?.message).toBe(inDoubt);
    }
  });

  it('stays in doubt when a try that may have worked is followed by a refusal', async () => {
    const { problem } = resend(
      () => lost(),
      () => refused(429, 'daily_quota_exceeded'),
    );
    expect(await problem()).toBeInstanceOf(NoticeInDoubt);
  });

  it('does not repeat what cannot work, and names the reason', async () => {
    for (const [status, name] of [
      [401, 'missing_api_key'],
      [403, 'validation_error'],
      [422, 'missing_required_field'],
      [429, 'daily_quota_exceeded'],
      [429, 'monthly_quota_exceeded'],
    ] as const) {
      const { calls, problem } = resend(() => refused(status, name));
      const error = await problem();
      expect(calls).toHaveLength(1);
      expect(error).not.toBeInstanceOf(NoticeInDoubt);
      expect(error?.message).toBe(`Resend answered with status ${status} (${name}).`);
    }
  });

  it('never repeats the notice, the address, the key or Resend’s own words in an error', async () => {
    const odd = () => new Response(`<p>${NOTICE.body} ${KEY}</p>`, { status: 400 });
    const named = () => refused(400, `bad: ${NOTICE.to}`);
    for (const answer of [odd, named]) {
      const error = await resend(answer).problem();
      expect(error?.message).toBe('Resend answered with status 400.');
    }
  });

  it('stops waiting for an answer that does not come', async () => {
    const slow = new ResendNotify({
      apiKey: KEY,
      from: FROM,
      timeoutMs: 10,
      retryDelayMs: 0,
      fetch: ((_url: unknown, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        })) as typeof fetch,
    });
    await expect(slow.send(NOTICE)).rejects.toThrow('Resend did not answer.');
  });

  it('refuses a WhatsApp notice', async () => {
    const { calls } = resend(accepted);
    const notify = new ResendNotify({ apiKey: KEY, from: FROM });
    await expect(notify.send({ ...NOTICE, channel: 'whatsapp' })).rejects.toThrow(/email only/);
    expect(calls).toHaveLength(0);
  });
});
