import { createHash, randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * A stand-in for Google on this machine: the consent screen, the token and revoke
 * endpoints, and the few Gmail calls Rolish makes. For tests only; nothing leaves the
 * machine. It is strict where Google is strict: wrong client, wrong redirect address, a
 * used code or a wrong PKCE verifier are refused.
 *
 * It is written from Google's published documentation. It is not Google: passing against
 * it says that Rolish does what the documentation asks, no more.
 */

export const FAKE_CLIENT_ID = 'fake-client.apps.example.test';
export const FAKE_CLIENT_SECRET = 'fake-client-secret-for-tests';
export const SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';
export const READ_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';

interface Grant {
  address: string;
  scopes: string[];
  isLive: boolean;
}
export interface StoredMail {
  id: string;
  threadId: string;
  address: string;
  labels: string[];
  headers: { name: string; value: string }[];
  body: string;
  at: number;
}
interface Failure {
  path: RegExp;
  status: number;
  body: unknown;
  /** Do the work and then lose the answer, as a dropped connection does. */
  afterwards?: boolean;
}

export interface FakeGoogleOptions {
  redirectUri: string;
  port?: number;
}

const token = (prefix: string) => `${prefix}${randomBytes(24).toString('base64url')}`;
const escape = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export class FakeGoogle {
  readonly mail: StoredMail[] = [];
  /** Every request, as "METHOD /path" without its query. */
  readonly requests: string[] = [];
  baseUrl = '';
  /** Milliseconds a refresh takes, so that callers overlap. */
  refreshDelayMs = 0;

  private readonly redirectUri: string;
  private readonly port: number;
  private server: Server | undefined;
  private readonly codes = new Map<string, { grant: Grant; challenge: string }>();
  private readonly refreshTokens = new Map<string, Grant>();
  private readonly accessTokens = new Map<string, Grant>();
  private readonly issued: string[] = [];
  private failures: Failure[] = [];
  private counter = 0;

  constructor(options: FakeGoogleOptions) {
    this.redirectUri = options.redirectUri;
    this.port = options.port ?? 0;
  }

  async start(): Promise<this> {
    this.server = createServer((request, response) => {
      this.handle(request, response).catch(() => {
        response.writeHead(500).end();
      });
    });
    await new Promise<void>((resolve) => this.server!.listen(this.port, '127.0.0.1', resolve));
    this.baseUrl = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
    return this;
  }

  async stop(): Promise<void> {
    const server = this.server;
    this.server = undefined;
    if (!server) return;
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  /** Everything secret this Google has handed out: none of it may show up anywhere. */
  get secrets(): string[] {
    return [...this.issued, FAKE_CLIENT_SECRET];
  }

  count(line: string): number {
    return this.requests.filter((item) => item === line).length;
  }

  /** The next request to a matching path gets this answer instead of the real one. */
  failNext(
    path: RegExp,
    status: number,
    body: unknown = {},
    how: { afterwards?: boolean } = {},
  ): void {
    this.failures.push({ path, status, body, ...how });
  }

  /** What a person does on the consent screen. Returns the query Google sends back. */
  approve(
    authorizeUrl: string,
    choice: { address: string; scopes?: string[] } | 'cancel',
  ): Record<string, string> {
    const query = new URL(authorizeUrl).searchParams;
    const problem = this.checkAuthorize(query);
    if (problem) throw new Error(`Google would refuse this: ${problem}`);
    const state = query.get('state') ?? '';
    if (choice === 'cancel') return { error: 'access_denied', state };
    const code = token('4/0');
    this.issued.push(code);
    const scopes = choice.scopes ?? (query.get('scope') ?? '').split(' ');
    this.codes.set(code, {
      grant: { address: choice.address, scopes, isLive: true },
      challenge: query.get('code_challenge') ?? '',
    });
    return { state, code, scope: scopes.join(' ') };
  }

  /** Google ends the connection: seven days in testing mode, or the person removed it. */
  endAccess(address: string): void {
    for (const grant of [...this.refreshTokens.values(), ...this.accessTokens.values()]) {
      if (grant.address === address) grant.isLive = false;
    }
  }

  /** Access tokens run out; the grant stands. */
  dropAccessTokens(): void {
    this.accessTokens.clear();
  }

  hasAccess(address: string): boolean {
    return [...this.refreshTokens.values()].some((g) => g.address === address && g.isLive);
  }

  receive(
    threadId: string,
    reply: { from: string; body: string; headers?: { name: string; value: string }[] },
  ): void {
    const first = this.mail.find((item) => item.threadId === threadId);
    if (!first) throw new Error('No such thread.');
    this.counter += 1;
    this.mail.push({
      id: `f${this.counter.toString(16).padStart(15, '0')}`,
      threadId,
      address: first.address,
      labels: ['INBOX', 'UNREAD'],
      headers: [{ name: 'From', value: reply.from }, ...(reply.headers ?? [])],
      body: reply.body,
      at: Date.now(),
    });
  }

  private checkAuthorize(query: URLSearchParams): string | null {
    if (query.get('client_id') !== FAKE_CLIENT_ID) return 'invalid_client';
    if (query.get('redirect_uri') !== this.redirectUri) return 'redirect_uri_mismatch';
    if (query.get('response_type') !== 'code') return 'response_type';
    if (query.get('access_type') !== 'offline') return 'access_type';
    if (query.get('prompt') !== 'consent') return 'prompt';
    if (query.get('code_challenge_method') !== 'S256') return 'code_challenge_method';
    if (!/^[\w-]{43}$/.test(query.get('code_challenge') ?? '')) return 'code_challenge';
    if (!query.get('state')) return 'state';
    if (query.has('include_granted_scopes')) return 'include_granted_scopes';
    return null;
  }

  private async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const url = new URL(request.url ?? '/', this.baseUrl);
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const text = Buffer.concat(chunks).toString('utf8');
    const send = (status: number, body: unknown) => {
      response.writeHead(status, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify(body));
    };
    if (url.pathname.startsWith('/_test/')) return this.control(url, text, send);

    this.requests.push(`${request.method} ${url.pathname}`);
    const index = this.failures.findIndex((item) => item.path.test(url.pathname));
    const failure = index === -1 ? undefined : this.failures.splice(index, 1)[0];
    if (failure && !failure.afterwards) return send(failure.status, failure.body);
    const answer = failure ? () => send(failure.status, failure.body) : send;

    if (url.pathname === '/o/oauth2/v2/auth') return this.consentScreen(url, response);
    if (url.pathname === '/choose') return this.choose(text, response);
    if (url.pathname === '/token') return this.tokens(new URLSearchParams(text), answer);
    if (url.pathname === '/revoke') return this.revoke(new URLSearchParams(text), answer);
    if (url.pathname.startsWith('/gmail/v1/users/me/')) {
      return this.gmail(request, url, text, answer);
    }
    return send(404, {});
  }

  /** For the browser tests, which run in another process. */
  private control(url: URL, text: string, send: (status: number, body: unknown) => void): void {
    const input = (text ? JSON.parse(text) : {}) as Record<string, string>;
    if (url.pathname === '/_test/reply') {
      const sent = this.mail.findLast(
        (item) => item.address === input.address && item.labels.includes('SENT'),
      );
      if (!sent) return send(404, {});
      this.receive(sent.threadId, { from: input.from ?? '', body: input.body ?? '' });
      return send(200, {});
    }
    if (url.pathname === '/_test/end-access') {
      this.endAccess(input.address ?? '');
      this.dropAccessTokens();
      return send(200, {});
    }
    if (url.pathname === '/_test/lose-next-send') {
      this.failNext(/\/messages\/send$/, 503);
      return send(200, {});
    }
    if (url.pathname === '/_test/mailbox') {
      const address = url.searchParams.get('of') ?? '';
      return send(200, {
        hasAccess: this.hasAccess(address),
        sent: this.mail
          .filter((item) => item.address === address && item.labels.includes('SENT'))
          .map((item) => ({
            subject: item.headers.find((header) => header.name === 'Subject')?.value,
            to: item.headers.find((header) => header.name === 'To')?.value,
          })),
      });
    }
    return send(404, {});
  }

  private consentScreen(url: URL, response: ServerResponse): void {
    const problem = this.checkAuthorize(url.searchParams);
    response.writeHead(problem ? 400 : 200, { 'Content-Type': 'text/html; charset=utf-8' });
    if (problem) return void response.end(`<h1>Error 400: ${escape(problem)}</h1>`);
    const box = (scope: string, label: string) =>
      `<p><label><input type="checkbox" name="scope" value="${scope}"> ${label}</label></p>`;
    response.end(`<!doctype html><html lang="en"><title>Stand-in for Google</title>
<meta name="viewport" content="width=device-width"><h1>Stand-in for Google</h1>
<form method="post" action="/choose"><input type="hidden" name="query" value="${escape(url.search)}">
<p><label>Account <input name="address" size="30"></label></p>
${box(SEND_SCOPE, 'Send email on your behalf')}${box(READ_SCOPE, 'View your email messages and settings')}
<button name="do" value="allow">Continue</button> <button name="do" value="cancel">Cancel</button></form></html>`);
  }

  private choose(text: string, response: ServerResponse): void {
    const form = new URLSearchParams(text);
    const back = new URL(this.redirectUri);
    const answer = this.approve(
      `${this.baseUrl}/o/oauth2/v2/auth${form.get('query') ?? ''}`,
      form.get('do') === 'allow'
        ? { address: form.get('address') ?? '', scopes: form.getAll('scope') }
        : 'cancel',
    );
    for (const [name, value] of Object.entries(answer)) back.searchParams.set(name, value);
    response.writeHead(302, { Location: back.toString() }).end();
  }

  private async tokens(
    form: URLSearchParams,
    send: (status: number, body: unknown) => void,
  ): Promise<void> {
    if (
      form.get('client_id') !== FAKE_CLIENT_ID ||
      form.get('client_secret') !== FAKE_CLIENT_SECRET
    ) {
      return send(401, { error: 'invalid_client', error_description: 'Unauthorized' });
    }
    const access = (grant: Grant) => {
      const value = token('ya29.');
      this.issued.push(value);
      this.accessTokens.set(value, grant);
      return {
        access_token: value,
        expires_in: 3599,
        scope: grant.scopes.join(' '),
        token_type: 'Bearer',
      };
    };
    if (form.get('grant_type') === 'authorization_code') {
      const code = form.get('code') ?? '';
      const known = this.codes.get(code);
      this.codes.delete(code);
      const challenge = createHash('sha256')
        .update(form.get('code_verifier') ?? '')
        .digest('base64url');
      if (!known || known.challenge !== challenge) return send(400, { error: 'invalid_grant' });
      if (form.get('redirect_uri') !== this.redirectUri) {
        return send(400, { error: 'redirect_uri_mismatch' });
      }
      const refresh = token('1//');
      this.issued.push(refresh);
      this.refreshTokens.set(refresh, known.grant);
      return send(200, { ...access(known.grant), refresh_token: refresh, unknown_field: 1 });
    }
    if (this.refreshDelayMs) await new Promise((done) => setTimeout(done, this.refreshDelayMs));
    const grant = this.refreshTokens.get(form.get('refresh_token') ?? '');
    if (!grant?.isLive) {
      return send(400, {
        error: 'invalid_grant',
        error_description: 'Token has been expired or revoked.',
      });
    }
    return send(200, access(grant));
  }

  private revoke(form: URLSearchParams, send: (status: number, body: unknown) => void): void {
    const value = form.get('token') ?? '';
    const grant = this.refreshTokens.get(value) ?? this.accessTokens.get(value);
    if (!grant?.isLive) return send(400, { error: 'invalid_token' });
    // As Google does: one token ends everything that account gave this project.
    this.endAccess(grant.address);
    return send(200, {});
  }

  private gmail(
    request: IncomingMessage,
    url: URL,
    text: string,
    send: (status: number, body: unknown) => void,
  ): void {
    const grant = this.accessTokens.get(
      (request.headers.authorization ?? '').replace(/^Bearer /, ''),
    );
    if (!grant?.isLive) {
      return send(401, { error: { code: 401, errors: [{ reason: 'authError' }] } });
    }
    const path = url.pathname.slice('/gmail/v1/users/me'.length);
    const isSend = request.method === 'POST' && path === '/messages/send';
    if (!grant.scopes.includes(isSend ? SEND_SCOPE : READ_SCOPE)) {
      return send(403, { error: { code: 403, errors: [{ reason: 'insufficientPermissions' }] } });
    }
    const mine = this.mail.filter((item) => item.address === grant.address);
    if (path === '/profile') {
      return send(200, { emailAddress: grant.address, messagesTotal: mine.length });
    }
    if (isSend) {
      const { raw, threadId } = JSON.parse(text) as { raw: string; threadId?: string };
      const mime = Buffer.from(raw, 'base64url').toString('utf8');
      const cut = mime.indexOf('\r\n\r\n');
      const headers = mime
        .slice(0, cut)
        .replace(/\r\n[ \t]+/g, ' ')
        .split('\r\n')
        .map((line) => ({
          name: line.slice(0, line.indexOf(':')),
          value: line.slice(line.indexOf(':') + 1).trim(),
        }));
      if (threadId && !mine.some((item) => item.threadId === threadId)) {
        return send(404, { error: { code: 404 } });
      }
      this.counter += 1;
      const id = `a${this.counter.toString(16).padStart(15, '0')}`;
      this.mail.push({
        id,
        threadId: threadId ?? id,
        address: grant.address,
        labels: ['SENT'],
        // As the real Gmail does: its own Message-ID in place of ours.
        headers: [
          ...headers.filter((header) => header.name.toLowerCase() !== 'message-id'),
          { name: 'Message-Id', value: `<${id}@mail.gmail.com>` },
          { name: 'From', value: grant.address },
        ],
        body: mime.slice(cut + 4),
        at: Date.now(),
      });
      return send(200, { id, threadId: threadId ?? id, labelIds: ['SENT'] });
    }
    const view = (item: StoredMail) => ({
      id: item.id,
      threadId: item.threadId,
      labelIds: item.labels,
      internalDate: String(item.at),
      payload: {
        mimeType: 'text/plain',
        headers: item.headers,
        body: { data: Buffer.from(item.body, 'utf8').toString('base64url') },
      },
    });
    if (path === '/messages') {
      const q = url.searchParams.get('q') ?? '';
      const wanted = /^rfc822msgid:(.+)$/.exec(q)?.[1];
      const [, after, before] = /^after:(\d+) before:(\d+)$/.exec(q) ?? [];
      const found = mine.filter(
        (item) =>
          item.labels.includes(url.searchParams.get('labelIds') ?? '') &&
          (after
            ? item.at >= Number(after) * 1000 && item.at < Number(before) * 1000
            : item.headers.some(
                (header) =>
                  header.name.toLowerCase() === 'message-id' && header.value === `<${wanted}>`,
              )),
      );
      return send(
        200,
        found.length
          ? { messages: found.map(({ id, threadId }) => ({ id, threadId })) }
          : { resultSizeEstimate: 0 },
      );
    }
    const one = /^\/messages\/([\w-]+)$/.exec(path)?.[1];
    const message = one && mine.find((item) => item.id === one);
    if (message) return send(200, view(message));
    const threadId = /^\/threads\/([\w-]+)$/.exec(path)?.[1];
    const thread = mine.filter((item) => item.threadId === threadId);
    if (thread.length) return send(200, { id: threadId, messages: thread.map(view) });
    return send(404, { error: { code: 404 } });
  }
}
