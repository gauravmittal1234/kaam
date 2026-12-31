import { describe, expect, it } from 'vitest';
import {
  MailDeliveryUnknownError,
  MailNotConnectedError,
  MailRefusedError,
  type OutboundMail,
  type SentMail,
} from '@/ports/mail';
import { GmailMail, keyedMessageId, type SendAttemptStore } from './gmail';
import { boundaryOf, deterministicMessageId } from './mime';

const BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';
const TOKEN = 'ya29.fake-token-for-tests-only';

const MAIL: OutboundMail = {
  accountId: 7,
  idempotencyKey: 'pitch-41-v2',
  fromName: 'Asha Demo',
  to: ['priya@tidewater.example'],
  cc: ['careers@tidewater.example'],
  subject: 'Backend engineer at Tidewater',
  bodyText: 'Hello Priya,\r\n\r\nExpected pay: ₹24,00,000.\r\n\r\nAsha',
};

interface Call {
  url: string;
  method: string;
  init: RequestInit;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Records every request and answers from `respond`. Nothing here touches the network. */
function recorder(respond: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
    const call = { url: String(url), method: init?.method ?? 'GET', init: init ?? {} };
    calls.push(call);
    return respond(call);
  }) as typeof fetch;
  return { calls, fetchFn };
}

const SECRET = 'test-only-message-id-secret-0123456789';

/** The durable record of sends in flight, held in memory for these tests. */
class MemoryAttempts implements SendAttemptStore {
  readonly rows = new Map<string, { done: SentMail | null }>();
  readonly log: string[] = [];
  async begin(accountId: number, key: string) {
    const id = `${accountId}:${key}`;
    const row = this.rows.get(id);
    this.log.push(`begin ${id}`);
    const startedAt = new Date('2026-12-27T17:10:00Z');
    if (row) return { isFirst: false, startedAt, done: row.done };
    this.rows.set(id, { done: null });
    return { isFirst: true, startedAt, done: null };
  }
  async finish(accountId: number, key: string, sent: SentMail) {
    this.log.push(`finish ${accountId}:${key}`);
    this.rows.set(`${accountId}:${key}`, { done: sent });
  }
  async abandon(accountId: number, key: string) {
    this.log.push(`abandon ${accountId}:${key}`);
    this.rows.delete(`${accountId}:${key}`);
  }
}

function adapter(
  fetchFn: typeof fetch,
  accounts: number[] = [],
  attempts: SendAttemptStore = new MemoryAttempts(),
) {
  return new GmailMail({
    accessTokenFor: async (accountId) => {
      accounts.push(accountId);
      return TOKEN;
    },
    fetch: fetchFn,
    attempts,
    messageIdSecret: SECRET,
  });
}

function authorization(call: Call | undefined): string | undefined {
  return (call?.init.headers as Record<string, string> | undefined)?.Authorization;
}

const b64url = (text: string) => Buffer.from(text, 'utf8').toString('base64url');

function header(mime: string, name: string): string | undefined {
  const head = mime.slice(0, mime.indexOf('\r\n\r\n')).replace(/\r\n[ \t]+/g, ' ');
  const line = head.split('\r\n').find((l) => l.toLowerCase().startsWith(`${name.toLowerCase()}:`));
  return line?.slice(name.length + 1).trim();
}

describe('GmailMail.send', () => {
  const rfcId = keyedMessageId(SECRET, MAIL.accountId, MAIL.idempotencyKey);
  const searchUrl = `${BASE}/messages?q=rfc822msgid:${encodeURIComponent(rfcId.slice(1, -1))}&labelIds=SENT&maxResults=1`;
  const readUrl = (id: string) =>
    `${BASE}/messages/${id}?format=metadata&metadataHeaders=Message-ID`;
  const stored = (id: string, messageId = rfcId) =>
    json({ id, threadId: 't', payload: { headers: [{ name: 'Message-Id', value: messageId }] } });
  const isSearch = (call: Call) => call.url.includes('/messages?q=');
  const isRead = (call: Call) => call.url.includes('format=metadata');
  const lines = (calls: Call[]) => calls.map((c) => `${c.method} ${c.url}`);

  /** A mailbox that has nothing under this id yet and accepts the send. */
  function sendRecorder() {
    return recorder((call) => {
      if (isSearch(call)) return json({ resultSizeEstimate: 0 });
      if (isRead(call)) return stored('m-new');
      return json({ id: 'm-new', threadId: 't-new', labelIds: ['SENT'] });
    });
  }

  it('writes the attempt down, looks for an earlier send, posts the MIME message, and reads back what Gmail stored', async () => {
    const { calls, fetchFn } = sendRecorder();
    const accounts: number[] = [];
    const attempts = new MemoryAttempts();
    const sent = await adapter(fetchFn, accounts, attempts).send(MAIL);

    expect(sent).toEqual({ messageId: 'm-new', threadId: 't-new', rfcMessageId: rfcId });
    expect(accounts).toEqual([7]);
    expect(lines(calls)).toEqual([
      `GET ${searchUrl}`,
      `POST ${BASE}/messages/send`,
      `GET ${readUrl('m-new')}`,
    ]);
    expect(attempts.log).toEqual(['begin 7:pitch-41-v2', 'finish 7:pitch-41-v2']);
    for (const call of calls) {
      expect(authorization(call)).toBe(`Bearer ${TOKEN}`);
      expect(call.url).not.toContain(TOKEN);
      expect(call.init.redirect).toBe('error');
      expect(call.init.signal).toBeInstanceOf(AbortSignal);
    }

    const post = calls[1];
    expect((post?.init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    const body = JSON.parse(String(post?.init.body)) as { raw: string; threadId?: string };
    expect(Object.keys(body)).toEqual(['raw']);
    expect(body.raw).toMatch(/^[A-Za-z0-9_-]+$/);
    const mime = Buffer.from(body.raw, 'base64url').toString('utf8');
    expect(header(mime, 'To')).toBe('priya@tidewater.example');
    expect(header(mime, 'Cc')).toBe('careers@tidewater.example');
    expect(header(mime, 'Subject')).toBe('Backend engineer at Tidewater');
    expect(header(mime, 'Message-ID')).toBe(rfcId);
    expect(header(mime, 'From')).toBeUndefined();
    const parts = [...mime.matchAll(/base64\r\n\r\n([A-Za-z0-9+/=\r\n]+)/g)].map((part) =>
      Buffer.from(part[1] ?? '', 'base64').toString('utf8'),
    );
    expect(parts).toHaveLength(2);
    const [text, html] = parts;
    expect(html).not.toMatch(/<img|<style|<script|style=/i);
    expect(text).toBe(MAIL.bodyText);
  });

  it('records the attempt before the first request leaves', async () => {
    const attempts = new MemoryAttempts();
    const seen: string[][] = [];
    const { fetchFn } = recorder((call) => {
      seen.push([...attempts.log]);
      return isSearch(call)
        ? json({})
        : isRead(call)
          ? stored('m-new')
          : json({ id: 'm-new', threadId: 't' });
    });
    await adapter(fetchFn, [], attempts).send(MAIL);
    expect(seen[0]).toEqual(['begin 7:pitch-41-v2']);
  });

  it('makes a Message-ID nobody outside can work out: keyed, and different for each mailbox', () => {
    expect(rfcId).toMatch(/^<rolish-[0-9a-f]{32}@mail\.rolish\.in>$/);
    expect(rfcId).not.toBe(deterministicMessageId(MAIL.idempotencyKey));
    expect(keyedMessageId(SECRET, 8, MAIL.idempotencyKey)).not.toBe(rfcId);
    expect(keyedMessageId(`${SECRET}x`, 7, MAIL.idempotencyKey)).not.toBe(rfcId);
    expect(keyedMessageId(SECRET, 7, MAIL.idempotencyKey)).toBe(rfcId);
  });

  it('returns the Message-ID Gmail stored, when it is not the one asked for', async () => {
    const rewritten = '<CAF=rewritten-by-gmail@mail.gmail.com>';
    const { fetchFn } = recorder((call) =>
      isSearch(call)
        ? json({})
        : isRead(call)
          ? stored('m-new', rewritten)
          : json({ id: 'm-new', threadId: 't-new' }),
    );
    expect((await adapter(fetchFn).send(MAIL)).rfcMessageId).toBe(rewritten);
  });

  it('still reports the send when reading it back fails: the mailbox has it', async () => {
    const attempts = new MemoryAttempts();
    const { fetchFn } = recorder((call) =>
      isSearch(call)
        ? json({})
        : isRead(call)
          ? new Response('no', { status: 500 })
          : json({ id: 'm-new', threadId: 't-new' }),
    );
    expect(await adapter(fetchFn, [], attempts).send(MAIL)).toEqual({
      messageId: 'm-new',
      threadId: 't-new',
      rfcMessageId: rfcId,
    });
    expect(attempts.log.at(-1)).toBe('finish 7:pitch-41-v2');
  });

  it('passes the thread id and reply headers when answering on a thread', async () => {
    const { calls, fetchFn } = sendRecorder();
    const inReplyTo = '<CAF=abc123@mail.tidewater.example>';
    await adapter(fetchFn).send({ ...MAIL, threadId: 't-77', inReplyTo });
    const body = JSON.parse(String(calls[1]?.init.body)) as { raw: string; threadId?: string };
    expect(body.threadId).toBe('t-77');
    const mime = Buffer.from(body.raw, 'base64url').toString('utf8');
    expect(header(mime, 'In-Reply-To')).toBe(inReplyTo);
    expect(header(mime, 'References')).toBe(inReplyTo);
  });

  it('does not send again when the mailbox already holds a sent message with this id', async () => {
    const { calls, fetchFn } = recorder((call) =>
      isSearch(call)
        ? json({ messages: [{ id: 'm-first', threadId: 't-first' }], resultSizeEstimate: 1 })
        : stored('m-first'),
    );
    const sent = await adapter(fetchFn).send(MAIL);
    expect(sent).toEqual({ messageId: 'm-first', threadId: 't-first', rfcMessageId: rfcId });
    expect(lines(calls)).toEqual([`GET ${searchUrl}`, `GET ${readUrl('m-first')}`]);
    // Only a message in Sent counts: the search itself asks for that label.
    expect(calls[0]!.url).toContain('labelIds=SENT');
  });

  it('answers a second send of one key from its own record, without asking Gmail anything', async () => {
    const { calls, fetchFn } = sendRecorder();
    const mail = adapter(fetchFn);
    const first = await mail.send(MAIL);
    const before = calls.length;
    const second = await mail.send({ ...MAIL });
    expect(second).toEqual(first);
    expect(calls).toHaveLength(before);
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);
  });

  it('when the answer to a send is lost, says so, and on the next try checks and does not send again', async () => {
    const attempts = new MemoryAttempts();
    let accepted = false;
    let indexed = false;
    const { calls, fetchFn } = recorder((call) => {
      if (isSearch(call)) {
        return json(indexed ? { messages: [{ id: 'm-1', threadId: 't-1' }] } : {});
      }
      if (isRead(call)) return stored('m-1');
      // Google takes the message; the answer never arrives.
      accepted = true;
      return Promise.reject(new Error('socket hang up'));
    });
    const mail = adapter(fetchFn, [], attempts);
    await expect(mail.send(MAIL)).rejects.toBeInstanceOf(MailDeliveryUnknownError);
    expect(accepted).toBe(true);
    expect(attempts.rows.get('7:pitch-41-v2')).toEqual({ done: null });

    // The search does not show it yet. Nothing is sent a second time.
    await expect(mail.send(MAIL)).rejects.toBeInstanceOf(MailDeliveryUnknownError);
    await expect(mail.send(MAIL)).rejects.toBeInstanceOf(MailDeliveryUnknownError);
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);

    // Once Gmail shows it, the same call resolves with the first send.
    indexed = true;
    expect(await mail.send(MAIL)).toEqual({
      messageId: 'm-1',
      threadId: 't-1',
      rfcMessageId: rfcId,
    });
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);
  });

  it('finds an earlier send although Gmail put its own Message-ID on it', async () => {
    const attempts = new MemoryAttempts();
    await attempts.begin(7, MAIL.idempotencyKey);
    const type = (boundary: string) =>
      json({
        id: 'x',
        threadId: 't',
        payload: {
          headers: [
            { name: 'Content-Type', value: `multipart/mixed; boundary="${boundary}"` },
            { name: 'Message-Id', value: '<CAOwn@mail.gmail.com>' },
          ],
        },
      });
    const { calls, fetchFn } = recorder((call) => {
      if (call.url.includes('rfc822msgid')) return json({ resultSizeEstimate: 0 });
      if (isSearch(call)) {
        return json({
          messages: [
            { id: 'other', threadId: 't-other' },
            { id: 'ours', threadId: 't-ours' },
          ],
        });
      }
      return type(call.url.includes('/ours?') ? boundaryOf(rfcId) : 'someone-else');
    });
    expect(await adapter(fetchFn, [], attempts).send(MAIL)).toEqual({
      messageId: 'ours',
      threadId: 't-ours',
      rfcMessageId: '<CAOwn@mail.gmail.com>',
    });
    expect(calls.filter((call) => call.method === 'POST')).toHaveLength(0);
    expect(decodeURIComponent(calls[1]!.url)).toContain('after:1798391340 before:1798392300');
  });

  it('does not send when an earlier attempt was started and never finished (the process died)', async () => {
    const attempts = new MemoryAttempts();
    await attempts.begin(7, MAIL.idempotencyKey);
    const { calls, fetchFn } = sendRecorder();
    await expect(adapter(fetchFn, [], attempts).send(MAIL)).rejects.toBeInstanceOf(
      MailDeliveryUnknownError,
    );
    expect(lines(calls)[0]).toBe(`GET ${searchUrl}`);
    expect(calls.every((call) => call.method === 'GET')).toBe(true);
  });

  it.each([500, 502, 503, 504])('treats a %i on the send itself as "not known"', async (status) => {
    const { fetchFn } = recorder((call) =>
      isSearch(call) ? json({}) : new Response('x', { status }),
    );
    await expect(adapter(fetchFn).send(MAIL)).rejects.toBeInstanceOf(MailDeliveryUnknownError);
  });

  it('lets a send that Gmail plainly refused be tried again', async () => {
    const attempts = new MemoryAttempts();
    let refuse = true;
    const { calls, fetchFn } = recorder((call) => {
      if (isSearch(call)) return json({});
      if (isRead(call)) return stored('m-2');
      if (refuse) return json({ error: { errors: [{ reason: 'invalidArgument' }] } }, 400);
      return json({ id: 'm-2', threadId: 't-2' });
    });
    const mail = adapter(fetchFn, [], attempts);
    await expect(mail.send(MAIL)).rejects.toThrow('Gmail answered 400.');
    expect(attempts.rows.size).toBe(0);
    refuse = false;
    expect((await mail.send(MAIL)).messageId).toBe('m-2');
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(2);
  });

  it('makes no request at all for a message it will not build', async () => {
    const { calls, fetchFn } = sendRecorder();
    const accounts: number[] = [];
    const attempts = new MemoryAttempts();
    await expect(
      adapter(fetchFn, accounts, attempts).send({ ...MAIL, subject: 'Hi\r\nBcc: eve@example.org' }),
    ).rejects.toThrow(Error);
    expect(calls).toEqual([]);
    expect(accounts).toEqual([]);
    expect(attempts.log).toEqual([]);
  });

  it('lets a refusal from accessTokenFor through unchanged', async () => {
    const { calls, fetchFn } = sendRecorder();
    const refusal = new MailNotConnectedError();
    const mail = new GmailMail({
      accessTokenFor: () => Promise.reject(refusal),
      fetch: fetchFn,
      attempts: new MemoryAttempts(),
      messageIdSecret: SECRET,
    });
    await expect(mail.send(MAIL)).rejects.toBe(refusal);
    await expect(mail.listThreadReplies({ accountId: 7, threadId: 't1' })).rejects.toBe(refusal);
    expect(calls).toEqual([]);
  });

  it('on 401 asks for a fresh token once and tries again; a second 401 means not connected', async () => {
    const asked: (boolean | undefined)[] = [];
    let stale = true;
    const { calls, fetchFn } = recorder((call) => {
      if (authorization(call) === 'Bearer stale') return json({ error: {} }, 401);
      if (isSearch(call)) return json({});
      if (isRead(call)) return stored('m-new');
      return json({ id: 'm-new', threadId: 't-new' });
    });
    const options = {
      fetch: fetchFn,
      messageIdSecret: SECRET,
      accessTokenFor: async (_id: number, how?: { forceRefresh?: boolean }) => {
        asked.push(how?.forceRefresh);
        if (how?.forceRefresh) stale = false;
        return stale ? 'stale' : 'fresh';
      },
    };
    const sent = await new GmailMail({ ...options, attempts: new MemoryAttempts() }).send(MAIL);
    expect(sent.messageId).toBe('m-new');
    expect(asked).toEqual([undefined, true]);
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);

    // A token that stays refused after the refresh: the mailbox is not connected.
    const dead = new GmailMail({
      ...options,
      attempts: new MemoryAttempts(),
      accessTokenFor: async () => 'stale',
    });
    await expect(dead.send(MAIL)).rejects.toBeInstanceOf(MailNotConnectedError);
  });

  it.each([
    [403, 'rateLimitExceeded'],
    [403, 'userRateLimitExceeded'],
    [403, 'dailyLimitExceeded'],
    [403, 'quotaExceeded'],
    [429, 'rateLimitExceeded'],
    [429, undefined],
  ])(
    'treats %i %s as "try again later", not as a mailbox that is not connected',
    async (status, reason) => {
      const { fetchFn } = recorder(() =>
        json(
          { error: { errors: reason ? [{ reason, message: 'for priya@tidewater.example' }] : [] } },
          status,
        ),
      );
      const failure = (await adapter(fetchFn)
        .send(MAIL)
        .catch((error: unknown) => error)) as Error;
      expect(failure).not.toBeInstanceOf(MailNotConnectedError);
      expect(failure).not.toBeInstanceOf(MailDeliveryUnknownError);
      expect(failure.message).toBe('Gmail is busy. Try again later.');
      expect(String(failure)).not.toContain('tidewater');
    },
  );

  it('says the mailbox is not connected on a 403 that is not about limits', async () => {
    const { calls, fetchFn } = recorder(() =>
      json(
        {
          error: {
            errors: [{ reason: 'insufficientPermissions' }],
            message: 'priya@tidewater.example',
          },
        },
        403,
      ),
    );
    const failure = await adapter(fetchFn)
      .send(MAIL)
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(MailNotConnectedError);
    expect(String(failure)).not.toContain('tidewater');
    expect(calls).toHaveLength(1);
  });

  it.each([
    ['insufficientPermissions', MailNotConnectedError],
    ['domainPolicy', MailRefusedError],
    [undefined, MailRefusedError],
  ])(
    'when the send itself is refused with 403 %s, says which, and the attempt is cleared',
    async (reason, kind) => {
      const attempts = new MemoryAttempts();
      const { fetchFn } = recorder((call) =>
        isSearch(call) ? json({}) : json({ error: reason ? { errors: [{ reason }] } : {} }, 403),
      );
      await expect(adapter(fetchFn, [], attempts).send(MAIL)).rejects.toBeInstanceOf(kind);
      expect(attempts.rows.size).toBe(0);
    },
  );

  it('keeps the reason Gmail gave when the attempt cannot be cleared', async () => {
    const attempts = new MemoryAttempts();
    attempts.abandon = () => Promise.reject(new Error('connection lost'));
    const { fetchFn } = recorder((call) => (isSearch(call) ? json({}) : json({}, 400)));
    await expect(adapter(fetchFn, [], attempts).send(MAIL)).rejects.toThrow('Gmail answered 400.');
  });

  it('treats a 408 on the send as "not known": the server gave up waiting, it did not refuse', async () => {
    const attempts = new MemoryAttempts();
    const { fetchFn } = recorder((call) => (isSearch(call) ? json({}) : json({}, 408)));
    await expect(adapter(fetchFn, [], attempts).send(MAIL)).rejects.toBeInstanceOf(
      MailDeliveryUnknownError,
    );
    expect(attempts.rows.size).toBe(1);
  });

  it('reports a 500 by status only, without the answer, token or mail', async () => {
    const { fetchFn } = recorder(
      () =>
        new Response('backend exploded: SECRET-DETAIL for priya@tidewater.example', {
          status: 500,
        }),
    );
    const failure = (await adapter(fetchFn)
      .send(MAIL)
      .catch((error: unknown) => error)) as Error;
    expect(failure).toBeInstanceOf(Error);
    expect(failure).not.toBeInstanceOf(MailNotConnectedError);
    expect(failure.message).toBe('Gmail answered 500.');
    expect(JSON.stringify(failure, Object.getOwnPropertyNames(failure))).not.toMatch(
      /SECRET-DETAIL|tidewater|ya29|Expected pay/,
    );
  });

  it('does not send when the search for an earlier send fails, and may start afresh next time', async () => {
    const attempts = new MemoryAttempts();
    const { calls, fetchFn } = recorder(() => new Response('nope', { status: 503 }));
    await expect(adapter(fetchFn, [], attempts).send(MAIL)).rejects.toThrow('Gmail answered 503.');
    expect(calls).toHaveLength(1);
    // Nothing was handed over by this first attempt, so nothing is in doubt.
    expect(attempts.rows.size).toBe(0);
  });

  it.each([
    ['not JSON', () => new Response('<html>oops</html>', { status: 200 })],
    ['JSON of the wrong shape', () => json({ id: 42 })],
    ['an empty id', () => json({ id: '', threadId: 't' })],
  ])('cannot say whether it went when the answer to the send is %s', async (_name, sendAnswer) => {
    const { fetchFn } = recorder((call) => (isSearch(call) ? json({}) : sendAnswer()));
    await expect(adapter(fetchFn).send(MAIL)).rejects.toBeInstanceOf(MailDeliveryUnknownError);
  });

  it('refuses a search answer of the wrong shape, and does not send', async () => {
    const { calls, fetchFn } = recorder(() => json({ messages: [{ id: 5 }] }));
    await expect(adapter(fetchFn).send(MAIL)).rejects.toThrow(
      'Gmail sent an answer that could not be read.',
    );
    expect(calls).toHaveLength(1);
  });

  it('says only that Gmail could not be reached when the request fails or times out', async () => {
    const broken = adapter((() =>
      Promise.reject(new Error(`connect failed with ${TOKEN}`))) as typeof fetch);
    const failure = (await broken.send(MAIL).catch((error: unknown) => error)) as Error;
    expect(failure.message).toBe('Gmail could not be reached.');
    expect(failure.cause).toBeUndefined();

    const slow = new GmailMail({
      accessTokenFor: async () => TOKEN,
      timeoutMs: 20,
      attempts: new MemoryAttempts(),
      messageIdSecret: SECRET,
      fetch: ((_url: unknown, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        })) as typeof fetch,
    });
    await expect(slow.send(MAIL)).rejects.toThrow('Gmail could not be reached.');
  });
});

describe('GmailMail.listThreadReplies', () => {
  const T0 = Date.UTC(2026, 10, 2, 9, 0, 0);

  function message(over: {
    id: string;
    labelIds?: string[];
    at?: number;
    headers?: Record<string, string>;
    payload?: Record<string, unknown>;
  }) {
    const headers = Object.entries({
      From: '"Priya Example" <priya@tidewater.example>',
      ...over.headers,
    }).map(([name, value]) => ({ name, value }));
    return {
      id: over.id,
      threadId: 't1',
      labelIds: over.labelIds ?? ['INBOX', 'UNREAD'],
      internalDate: String(over.at ?? T0),
      payload: {
        mimeType: 'text/plain',
        filename: '',
        body: { size: 5, data: b64url(`body of ${over.id}`) },
        ...over.payload,
        headers,
      },
    };
  }

  function threadRecorder(messages: unknown[]) {
    return recorder(() => json({ id: 't1', historyId: '9', messages }));
  }

  it('asks for the one thread and nothing else', async () => {
    const { calls, fetchFn } = threadRecorder([message({ id: 'r1' })]);
    const accounts: number[] = [];
    await adapter(fetchFn, accounts).listThreadReplies({
      accountId: 7,
      threadId: '18c2f0a9b7d1e345',
    });
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      `GET ${BASE}/threads/18c2f0a9b7d1e345?format=full`,
    ]);
    expect(authorization(calls[0])).toBe(`Bearer ${TOKEN}`);
    expect(calls[0]?.url).not.toContain(TOKEN);
    expect(calls[0]?.init.redirect).toBe('error');
    expect(calls[0]?.init.body).toBeUndefined();
    expect(accounts).toEqual([7]);
  });

  it.each([
    '',
    '..',
    '../messages',
    't1/../../messages',
    't1?q=is:unread',
    't1#x',
    'a b',
    '%2e%2e',
  ])('refuses the thread id %j without calling Gmail', async (threadId) => {
    const { calls, fetchFn } = threadRecorder([]);
    await expect(adapter(fetchFn).listThreadReplies({ accountId: 7, threadId })).rejects.toThrow(
      Error,
    );
    expect(calls).toEqual([]);
  });

  it('parses the sender, the time and the plain-text body', async () => {
    const { fetchFn } = threadRecorder([
      message({ id: 'r1', payload: { body: { data: b64url('Thanks Asha — ₹ नमस्ते') } } }),
    ]);
    const replies = await adapter(fetchFn).listThreadReplies({ accountId: 7, threadId: 't1' });
    expect(replies).toEqual([
      {
        messageId: 'r1',
        from: 'priya@tidewater.example',
        fromName: 'Priya Example',
        receivedAt: new Date(T0),
        bodyText: 'Thanks Asha — ₹ नमस्ते',
        isAutoSubmitted: false,
        isBounce: false,
      },
    ]);
  });

  it.each([
    ['"Priya Example" <Priya@Tidewater.Example>', 'priya@tidewater.example', 'Priya Example'],
    ['Priya Example <priya@tidewater.example>', 'priya@tidewater.example', 'Priya Example'],
    [
      '"Example, Priya \\"PJ\\"" <priya@tidewater.example>',
      'priya@tidewater.example',
      'Example, Priya "PJ"',
    ],
    ['<priya@tidewater.example>', 'priya@tidewater.example', null],
    ['PRIYA@tidewater.example', 'priya@tidewater.example', null],
    ['priya@tidewater.example (Priya Example)', 'priya@tidewater.example', 'Priya Example'],
    [
      '=?UTF-8?B?4KSq4KWN4KSw4KS/4KSv4KS+?= <priya@tidewater.example>',
      'priya@tidewater.example',
      'प्रिया',
    ],
    [
      '=?utf-8?Q?Priy=C3=A1_Example?= <priya@tidewater.example>',
      'priya@tidewater.example',
      'Priyá Example',
    ],
    [
      '"<eve@example.org>" <priya@tidewater.example>',
      'priya@tidewater.example',
      '<eve@example.org>',
    ],
    ['nonsense', '', null],
  ])('reads the From header %j', async (from, address, name) => {
    const { fetchFn } = threadRecorder([message({ id: 'r1', headers: { From: from } })]);
    const [reply] = await adapter(fetchFn).listThreadReplies({ accountId: 7, threadId: 't1' });
    expect(reply?.from).toBe(address);
    expect(reply?.fromName ?? null).toBe(name);
  });

  it('finds headers whatever their letter case', async () => {
    const { fetchFn } = threadRecorder([
      message({
        id: 'r1',
        headers: { From: '', FROM: 'jo@example.org', 'auto-submitted': 'auto-replied' },
      }),
    ]);
    const [reply] = await adapter(fetchFn).listThreadReplies({ accountId: 7, threadId: 't1' });
    expect(reply?.isAutoSubmitted).toBe(true);
  });

  it('skips what we sent and drafts, and keeps the rest in order', async () => {
    const { fetchFn } = threadRecorder([
      message({ id: 'ours', labelIds: ['SENT'] }),
      message({ id: 'r1', at: T0 + 1000 }),
      message({ id: 'ours-2', labelIds: ['SENT', 'INBOX'], at: T0 + 2000 }),
      message({ id: 'draft', labelIds: ['DRAFT'], at: T0 + 2500 }),
      message({ id: 'r2', at: T0 + 3000, labelIds: [] }),
    ]);
    const replies = await adapter(fetchFn).listThreadReplies({ accountId: 7, threadId: 't1' });
    expect(replies.map((r) => r.messageId)).toEqual(['r1', 'r2']);
  });

  it('returns only replies newer than `since`', async () => {
    const { fetchFn } = threadRecorder([
      message({ id: 'old', at: T0 - 1 }),
      message({ id: 'same', at: T0 }),
      message({ id: 'new', at: T0 + 1 }),
    ]);
    const mail = adapter(fetchFn);
    const replies = await mail.listThreadReplies({
      accountId: 7,
      threadId: 't1',
      since: new Date(T0),
    });
    expect(replies.map((r) => r.messageId)).toEqual(['new']);
    expect(replies[0]?.receivedAt).toEqual(new Date(T0 + 1));
    const all = await mail.listThreadReplies({ accountId: 7, threadId: 't1' });
    expect(all.map((r) => r.messageId)).toEqual(['old', 'same', 'new']);
  });

  it('answers with nothing for a thread with no messages', async () => {
    const { fetchFn } = recorder(() => json({ id: 't1' }));
    expect(await adapter(fetchFn).listThreadReplies({ accountId: 7, threadId: 't1' })).toEqual([]);
  });

  it('takes the first text/plain part from nested multipart, never the HTML', async () => {
    const html = '<p>Thanks</p><img src="https://tracker.example/p.gif">';
    const { calls, fetchFn } = threadRecorder([
      message({
        id: 'r1',
        payload: {
          mimeType: 'multipart/mixed',
          body: { size: 0 },
          parts: [
            {
              mimeType: 'multipart/alternative',
              body: { size: 0 },
              parts: [
                { mimeType: 'text/html', body: { data: b64url(html) } },
                { mimeType: 'TEXT/Plain', body: { data: b64url('Thanks, let us talk Tuesday.') } },
              ],
            },
            {
              mimeType: 'text/plain',
              filename: 'notes.txt',
              body: { attachmentId: 'att-1', size: 10 },
            },
            { mimeType: 'text/plain', body: { data: b64url('second plain part') } },
          ],
        },
      }),
    ]);
    const [reply] = await adapter(fetchFn).listThreadReplies({ accountId: 7, threadId: 't1' });
    expect(reply?.bodyText).toBe('Thanks, let us talk Tuesday.');
    expect(calls).toHaveLength(1);
  });

  it('does not take a text attachment for the body', async () => {
    const { fetchFn } = threadRecorder([
      message({
        id: 'r1',
        payload: {
          mimeType: 'multipart/mixed',
          body: { size: 0 },
          parts: [
            { mimeType: 'text/plain', filename: 'notes.txt', body: { data: b64url('file text') } },
            { mimeType: 'text/plain', filename: '', body: { data: b64url('the real body') } },
          ],
        },
      }),
    ]);
    const [reply] = await adapter(fetchFn).listThreadReplies({ accountId: 7, threadId: 't1' });
    expect(reply?.bodyText).toBe('the real body');
  });

  it('gives an empty body for an HTML-only message and fetches nothing', async () => {
    const html =
      '<a href="https://evil.example/x">click</a><img src="https://tracker.example/p.gif">';
    const { calls, fetchFn } = threadRecorder([
      message({ id: 'top', payload: { mimeType: 'text/html', body: { data: b64url(html) } } }),
      message({
        id: 'nested',
        payload: {
          mimeType: 'multipart/alternative',
          body: { size: 0 },
          parts: [{ mimeType: 'text/html', body: { data: b64url(html) } }],
        },
      }),
      message({
        id: 'elsewhere',
        payload: { mimeType: 'text/plain', body: { attachmentId: 'att-9', size: 900000 } },
      }),
    ]);
    const replies = await adapter(fetchFn).listThreadReplies({ accountId: 7, threadId: 't1' });
    expect(replies.map((r) => r.bodyText)).toEqual(['', '', '']);
    expect(calls).toHaveLength(1);
  });

  it('caps the body at 50,000 characters', async () => {
    const { fetchFn } = threadRecorder([
      message({ id: 'r1', payload: { body: { data: b64url('x'.repeat(60_000)) } } }),
    ]);
    const [reply] = await adapter(fetchFn).listThreadReplies({ accountId: 7, threadId: 't1' });
    expect(reply?.bodyText).toHaveLength(50_000);
  });

  it.each([
    [{ 'Auto-Submitted': 'auto-replied' }, true],
    [{ 'Auto-Submitted': 'auto-generated; owner-email="x@example.org"' }, true],
    [{ 'Auto-Submitted': 'no' }, false],
    [{ 'Auto-Submitted': ' NO ' }, false],
    [{ Precedence: 'bulk' }, true],
    [{ Precedence: 'Auto_Reply' }, true],
    [{ Precedence: 'junk' }, true],
    [{ Precedence: 'list' }, false],
    [{ 'X-Autoreply': 'yes' }, true],
    [{ 'X-Autorespond': '' }, true],
    [{ Subject: 'Auto-Submitted: auto-replied' }, false],
  ] as [Record<string, string>, boolean][])(
    'reads %j as auto-submitted: %s',
    async (headers, flag) => {
      const { fetchFn } = threadRecorder([message({ id: 'r1', headers })]);
      const [reply] = await adapter(fetchFn).listThreadReplies({ accountId: 7, threadId: 't1' });
      expect(reply?.isAutoSubmitted).toBe(flag);
      expect(reply?.isBounce).toBe(false);
    },
  );

  it.each([
    [{ From: 'Mail Delivery Subsystem <mailer-daemon@googlemail.example>' }, true],
    [{ From: 'MAILER-DAEMON@mx.tidewater.example' }, true],
    [{ From: 'postmaster@tidewater.example' }, true],
    [{ From: 'Post Master <postmaster.team@tidewater.example>' }, false],
    [
      {
        From: 'bounces@tidewater.example',
        'Content-Type': 'multipart/report; report-type=delivery-status; boundary="b1"',
      },
      true,
    ],
    [
      {
        From: 'bounces@tidewater.example',
        'Content-Type': 'Multipart/Report; boundary="b1"; Report-Type="delivery-status"',
      },
      true,
    ],
    [
      {
        From: 'bounces@tidewater.example',
        'Content-Type': 'multipart/report; report-type=disposition-notification; boundary="b1"',
      },
      false,
    ],
    [{ 'Content-Type': 'text/plain; charset=utf-8' }, false],
  ] as [Record<string, string>, boolean][])('reads %j as a bounce: %s', async (headers, flag) => {
    const { fetchFn } = threadRecorder([message({ id: 'r1', headers })]);
    const [reply] = await adapter(fetchFn).listThreadReplies({ accountId: 7, threadId: 't1' });
    expect(reply?.isBounce).toBe(flag);
  });

  it.each([
    [401, MailNotConnectedError],
    [403, MailRefusedError],
  ])('says what a %i with no reason means', async (status, kind) => {
    const { fetchFn } = recorder(() => json({ error: { message: 'no' } }, status));
    await expect(
      adapter(fetchFn).listThreadReplies({ accountId: 7, threadId: 't1' }),
    ).rejects.toBeInstanceOf(kind);
  });

  it('reads a thread that is gone as a thread with no replies', async () => {
    const { fetchFn } = recorder(
      () => new Response('thread t1 of priya@tidewater.example', { status: 404 }),
    );
    expect(await adapter(fetchFn).listThreadReplies({ accountId: 7, threadId: 't1' })).toEqual([]);
  });

  it('reports other failures by status only', async () => {
    const { fetchFn } = recorder(
      () => new Response('thread t1 of priya@tidewater.example', { status: 500 }),
    );
    const failure = (await adapter(fetchFn)
      .listThreadReplies({ accountId: 7, threadId: 't1' })
      .catch((error: unknown) => error)) as Error;
    expect(failure.message).toBe('Gmail answered 500.');
  });

  it('does not call a rate limit "not connected" when reading either', async () => {
    const { fetchFn } = recorder(() =>
      json({ error: { errors: [{ reason: 'userRateLimitExceeded' }] } }, 403),
    );
    await expect(
      adapter(fetchFn).listThreadReplies({ accountId: 7, threadId: 't1' }),
    ).rejects.toThrow('Gmail is busy. Try again later.');
  });

  it.each([
    ['not JSON', () => new Response('oops', { status: 200 })],
    ['a message without a date', () => json({ messages: [{ id: 'r1', payload: {} }] })],
    ['a date that is not a number', () => json({ messages: [{ id: 'r1', internalDate: 'soon' }] })],
    ['messages that are not a list', () => json({ messages: 'many' })],
  ])('refuses an answer that is %s', async (_name, answer) => {
    const { fetchFn } = recorder(answer);
    await expect(
      adapter(fetchFn).listThreadReplies({ accountId: 7, threadId: 't1' }),
    ).rejects.toThrow('Gmail sent an answer that could not be read.');
  });
});

describe('GmailMail.listSiteMail', () => {
  const PASS = 'mx.google.com; dkim=pass header.i=@naukri.com; dmarc=pass (p=REJECT) header.from=';
  const mail = (id: string, from: string, result: string, labelIds = ['INBOX']) => ({
    id,
    threadId: id,
    labelIds,
    internalDate: '1798614000000',
    payload: {
      mimeType: 'text/html',
      filename: '',
      body: { data: b64url('<a href="https://www.naukri.com/x">Job</a>') },
      headers: [
        { name: 'Authentication-Results', value: result },
        // What a sender wrote itself stands lower, and does not count.
        { name: 'Authentication-Results', value: `${PASS}naukri.com` },
        { name: 'From', value: from },
      ],
    },
  });
  const inbox = (mails: ReturnType<typeof mail>[]) =>
    recorder(({ url }) => {
      const id = /\/messages\/([\w-]+)\?/.exec(url)?.[1];
      return id
        ? json(mails.find((one) => one.id === id))
        : json({ messages: mails.map((one) => ({ id: one.id, threadId: one.id })) });
    });
  const ask = { accountId: 7, domains: ['naukri.com'], since: new Date(0), limit: 10 };

  it('opens an email only when Gmail vouches for its sender', async () => {
    const { calls, fetchFn } = inbox([
      mail('good', 'Naukri <alerts@mail.naukri.com>', `${PASS}mail.naukri.com`),
      mail(
        'forged',
        'Naukri <alerts@naukri.com>',
        'mx.google.com; dmarc=fail header.from=naukri.com',
      ),
      mail('other', 'A <a@notnaukri.com>', `${PASS}notnaukri.com`),
      mail('mine', 'N <a@naukri.com>', `${PASS}naukri.com`, ['SENT']),
    ]);
    const found = await adapter(fetchFn).listSiteMail(ask);
    expect(found).toEqual([
      expect.objectContaining({
        messageId: 'good',
        senderDomain: 'mail.naukri.com',
        bodyText: '',
        bodyHtml: '<a href="https://www.naukri.com/x">Job</a>',
      }),
    ]);
    expect(calls.filter(({ url }) => url.includes('format=full')).map(({ url }) => url)).toEqual([
      `${BASE}/messages/good?format=full`,
    ]);
    expect(decodeURIComponent(calls[0]!.url)).toContain('q={from:naukri.com} after:0');
  });

  it('asks for nothing without a domain, and refuses what is not one', async () => {
    const { calls, fetchFn } = inbox([]);
    expect(await adapter(fetchFn).listSiteMail({ ...ask, domains: [] })).toEqual([]);
    await expect(
      adapter(fetchFn).listSiteMail({ ...ask, domains: ['x} OR {in:anywhere'] }),
    ).rejects.toThrow();
    expect(calls).toEqual([]);
  });
});
