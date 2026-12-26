import { describe, expect, it } from 'vitest';
import { MailNotConnectedError, type OutboundMail } from '@/ports/mail';
import { GmailMail } from './gmail';
import { deterministicMessageId } from './mime';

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

function adapter(fetchFn: typeof fetch, accounts: number[] = []) {
  return new GmailMail({
    accessTokenFor: async (accountId) => {
      accounts.push(accountId);
      return TOKEN;
    },
    fetch: fetchFn,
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
  const rfcId = deterministicMessageId(MAIL.idempotencyKey);
  const searchUrl = `${BASE}/messages?q=rfc822msgid:${encodeURIComponent(rfcId.slice(1, -1))}&maxResults=1`;

  function sendRecorder() {
    return recorder((call) =>
      call.method === 'GET'
        ? json({ resultSizeEstimate: 0 })
        : json({ id: 'm-new', threadId: 't-new', labelIds: ['SENT'] }),
    );
  }

  it('looks for an earlier send, then posts the MIME message as base64url', async () => {
    const { calls, fetchFn } = sendRecorder();
    const accounts: number[] = [];
    const sent = await adapter(fetchFn, accounts).send(MAIL);

    expect(sent).toEqual({ messageId: 'm-new', threadId: 't-new', rfcMessageId: rfcId });
    expect(accounts).toEqual([7]);
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      `GET ${searchUrl}`,
      `POST ${BASE}/messages/send`,
    ]);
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
    expect(mime.toLowerCase()).not.toContain('text/html');
    const text = Buffer.from(mime.slice(mime.indexOf('\r\n\r\n') + 4), 'base64').toString('utf8');
    expect(text).toBe(MAIL.bodyText);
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

  it('does not send again when the same key was already sent', async () => {
    const { calls, fetchFn } = recorder(() =>
      json({ messages: [{ id: 'm-first', threadId: 't-first' }], resultSizeEstimate: 1 }),
    );
    const sent = await adapter(fetchFn).send(MAIL);
    expect(sent).toEqual({ messageId: 'm-first', threadId: 't-first', rfcMessageId: rfcId });
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([`GET ${searchUrl}`]);
  });

  it('gives the same answer for two sends of one key', async () => {
    const store: { id: string; threadId: string }[] = [];
    const { calls, fetchFn } = recorder((call) => {
      if (call.method === 'GET') return json({ messages: store.slice(0, 1) });
      store.push({ id: `m-${store.length + 1}`, threadId: `t-${store.length + 1}` });
      return json(store.at(-1));
    });
    const mail = adapter(fetchFn);
    const first = await mail.send(MAIL);
    const second = await mail.send({ ...MAIL });
    expect(second).toEqual(first);
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);
  });

  it('makes no request at all for a message it will not build', async () => {
    const { calls, fetchFn } = sendRecorder();
    const accounts: number[] = [];
    await expect(
      adapter(fetchFn, accounts).send({ ...MAIL, subject: 'Hi\r\nBcc: eve@example.org' }),
    ).rejects.toThrow(Error);
    expect(calls).toEqual([]);
    expect(accounts).toEqual([]);
  });

  it('lets a refusal from accessTokenFor through unchanged', async () => {
    const { calls, fetchFn } = sendRecorder();
    const refusal = new MailNotConnectedError();
    const mail = new GmailMail({ accessTokenFor: () => Promise.reject(refusal), fetch: fetchFn });
    await expect(mail.send(MAIL)).rejects.toBe(refusal);
    await expect(mail.listThreadReplies({ accountId: 7, threadId: 't1' })).rejects.toBe(refusal);
    expect(calls).toEqual([]);
  });

  it.each([401, 403])('says the mailbox is not connected on %i', async (status) => {
    const { calls, fetchFn } = recorder(() =>
      json({ error: { message: `Invalid Credentials for priya@tidewater.example` } }, status),
    );
    const failure = await adapter(fetchFn)
      .send(MAIL)
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(MailNotConnectedError);
    expect(String(failure)).not.toContain('tidewater');
    expect(calls).toHaveLength(1);
  });

  it('says the mailbox is not connected when the send itself is refused', async () => {
    const { fetchFn } = recorder((call) =>
      call.method === 'GET' ? json({}) : json({ error: {} }, 403),
    );
    await expect(adapter(fetchFn).send(MAIL)).rejects.toBeInstanceOf(MailNotConnectedError);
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

  it('does not send when the search for an earlier send fails', async () => {
    const { calls, fetchFn } = recorder(() => new Response('nope', { status: 503 }));
    await expect(adapter(fetchFn).send(MAIL)).rejects.toThrow('Gmail answered 503.');
    expect(calls).toHaveLength(1);
  });

  it.each([
    ['not JSON', () => new Response('<html>oops</html>', { status: 200 })],
    ['JSON of the wrong shape', () => json({ id: 42 })],
    ['an empty id', () => json({ id: '', threadId: 't' })],
  ])('refuses an answer that is %s', async (_name, sendAnswer) => {
    const { fetchFn } = recorder((call) => (call.method === 'GET' ? json({}) : sendAnswer()));
    await expect(adapter(fetchFn).send(MAIL)).rejects.toThrow(
      'Gmail sent an answer that could not be read.',
    );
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

  it.each([401, 403])('says the mailbox is not connected on %i', async (status) => {
    const { fetchFn } = recorder(() => json({ error: { message: 'no' } }, status));
    await expect(
      adapter(fetchFn).listThreadReplies({ accountId: 7, threadId: 't1' }),
    ).rejects.toBeInstanceOf(MailNotConnectedError);
  });

  it('reports other failures by status only', async () => {
    const { fetchFn } = recorder(
      () => new Response('thread t1 of priya@tidewater.example', { status: 404 }),
    );
    const failure = (await adapter(fetchFn)
      .listThreadReplies({ accountId: 7, threadId: 't1' })
      .catch((error: unknown) => error)) as Error;
    expect(failure.message).toBe('Gmail answered 404.');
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
