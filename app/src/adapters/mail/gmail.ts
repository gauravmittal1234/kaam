/*
 * ============================================================================
 * NOT VERIFIED: written against Google's published Gmail REST API and exercised
 * only against a stand-in (src/test/fake-google.ts). It has never talked to
 * Gmail. docs/GMAIL_TEST.md describes the first real run.
 * ============================================================================
 */
import { createHmac } from 'node:crypto';
import { z } from 'zod';
import { getLogger } from '@/lib/logger';
import {
  MailDeliveryUnknownError,
  MailNotConnectedError,
  MailRefusedError,
  type MailPort,
  type OutboundMail,
  type SentMail,
  type SiteMail,
  type ThreadReply,
} from '@/ports/mail';
import { boundaryOf, buildMimeMessage } from './mime';

const DEFAULT_BASE_URL = 'https://gmail.googleapis.com/gmail/v1/users/me';
const DEFAULT_TIMEOUT_MS = 20_000;
const MAX_BODY_CHARS = 50_000;
/** The emails of job sites are mostly layout. */
const MAX_HTML_CHARS = 1_000_000;
const MAX_NAME_CHARS = 200;
/** Gmail ids are short hex strings. Anything else never reaches a URL. */
const THREAD_ID = /^[A-Za-z0-9_-]{1,128}$/;
const UNREADABLE = 'Gmail sent an answer that could not be read.';

/**
 * The durable record of sends in flight. `begin` must be committed before it resolves:
 * it is what lets a retry tell "never started" from "started, answer unknown".
 */
export interface SendAttemptStore {
  /**
   * Note that a send under this key is starting. `isFirst` is false when one was noted
   * before; `done` holds what that one ended with, if it is known to have gone, and
   * `startedAt` when it began.
   */
  begin(accountId: number, key: string): Promise<SendAttempt>;
  /** The mailbox has the message. */
  finish(accountId: number, key: string, sent: SentMail): Promise<void>;
  /** It is certain that nothing went: a later send under this key may start afresh. */
  abandon(accountId: number, key: string): Promise<void>;
}

export interface SendAttempt {
  isFirst: boolean;
  startedAt: Date;
  done: SentMail | null;
}

export interface TokenRequest {
  /** Gmail has refused the last token: get a new one. */
  forceRefresh?: boolean;
  /** The token that was refused. */
  refused?: string;
  /** Only this mailbox will do. */
  mailboxId?: number;
}

export interface GmailMailOptions {
  /**
   * A current access token for that candidate's mailbox. Rejects (with
   * `MailNotConnectedError`) when the mailbox is not connected; that passes through unchanged.
   * Called a second time with `forceRefresh` when Gmail refuses the first token.
   */
  accessTokenFor: (accountId: number, how?: TokenRequest) => Promise<string>;
  /** Told when Gmail refuses a token for good, so the candidate can be asked to reconnect. */
  onRefused?: (accountId: number, token: string) => Promise<void>;
  /** Where sends in flight are written down. */
  attempts: SendAttemptStore;
  /** A server-side secret. Message-IDs are derived from it, so nobody outside can work one out. */
  messageIdSecret: string;
  fetch?: typeof globalThis.fetch;
  /** Gmail's address for "me". Tests point it at a stand-in. */
  baseUrl?: string;
  /** Default 20 s, for each request. */
  timeoutMs?: number;
}

/**
 * The Message-ID for one send: a keyed hash of the mailbox and the idempotency key. The
 * same send always gets the same id, so it can be found again; without the secret the id
 * of a send cannot be guessed, so nobody can plant a message that looks like one of ours.
 */
export function keyedMessageId(secret: string, accountId: number, idempotencyKey: string): string {
  const mac = createHmac('sha256', secret)
    .update(`gmail-message-id\n${accountId}\n${idempotencyKey}`, 'utf8')
    .digest('hex');
  return `<rolish-${mac.slice(0, 32)}@mail.rolish.in>`;
}

/** Gmail's own words for "too many requests". Nothing else of an error answer is read. */
const LIMIT_REASONS = new Set([
  'rateLimitExceeded',
  'userRateLimitExceeded',
  'dailyLimitExceeded',
  'quotaExceeded',
]);
const NOT_SWITCHED_ON = new Set(['accessNotConfigured', 'SERVICE_DISABLED']);
const NO_PERMISSION = new Set(['insufficientPermissions', 'ACCESS_TOKEN_SCOPE_INSUFFICIENT']);
const reasons = z.array(z.looseObject({ reason: z.string().optional() })).optional();
const errorSchema = z.object({ error: z.object({ errors: reasons, details: reasons }) });

/** Gmail answered, and the answer was a refusal. */
class GmailRefusal extends Error {
  constructor(
    readonly status: number,
    message = `Gmail answered ${status}.`,
  ) {
    super(message);
  }
}
/** Gmail did not answer: the request may or may not have arrived. */
class GmailUnreachable extends Error {
  constructor() {
    super('Gmail could not be reached.');
  }
}
/** Gmail answered 2xx with something that is not the answer expected. */
class GmailUnreadable extends Error {
  constructor() {
    super(UNREADABLE);
  }
}

interface Session {
  accountId: number;
  mailboxId?: number;
  token: string;
}

const idSchema = z.string().min(1);
const messageRefSchema = z.object({ id: idSchema, threadId: idSchema });
const storedSchema = z.object({
  payload: z
    .object({ headers: z.array(z.object({ name: z.string(), value: z.string() })).optional() })
    .optional(),
});
/** One `<…>` with no spaces: what a Message-ID header holds. */
const MESSAGE_ID = /^<[\x21-\x3b\x3d\x3f-\x7e]{1,250}>$/;
/** A send is over, one way or the other, long before this. */
const SEND_WINDOW_SECONDS = 15 * 60;
const searchSchema = z.object({ messages: z.array(messageRefSchema).optional() });

interface GmailPart {
  mimeType?: string | undefined;
  filename?: string | undefined;
  headers?: { name: string; value: string }[] | undefined;
  body?: { data?: string | undefined } | undefined;
  parts?: GmailPart[] | undefined;
}

const partSchema: z.ZodType<GmailPart> = z.lazy(() =>
  z.object({
    mimeType: z.string().optional(),
    filename: z.string().optional(),
    headers: z.array(z.object({ name: z.string(), value: z.string() })).optional(),
    body: z.object({ data: z.string().optional() }).optional(),
    parts: z.array(partSchema).optional(),
  }),
);

const messageSchema = z.object({
  id: idSchema,
  labelIds: z.array(z.string()).optional(),
  /** Epoch milliseconds, as a string. */
  internalDate: z.string().regex(/^\d{1,15}$/),
  payload: partSchema.optional(),
});
const threadSchema = z.object({ messages: z.array(messageSchema).optional() });

function headerOf(part: GmailPart | undefined, name: string): string | undefined {
  return part?.headers?.find((header) => header.name.toLowerCase() === name)?.value;
}

function decodeBytes(bytes: Uint8Array, charset: string | undefined): string {
  try {
    return new TextDecoder(charset ?? 'utf-8').decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

/** The first part of this kind that is not an attached file. */
function findPart(
  part: GmailPart | undefined,
  type: 'text/plain' | 'text/html',
  depth = 0,
): GmailPart | undefined {
  if (!part || depth > 20) return undefined;
  if (part.mimeType?.toLowerCase() === type && !part.filename) return part;
  for (const child of part.parts ?? []) {
    const found = findPart(child, type, depth + 1);
    if (found) return found;
  }
  return undefined;
}

/** HTML is read only of a job site's own email, in `listSiteMail`. */
function bodyTextOf(
  payload: GmailPart | undefined,
  type: 'text/plain' | 'text/html' = 'text/plain',
  max = MAX_BODY_CHARS,
): string {
  const part = findPart(payload, type);
  // No data means Gmail keeps the text elsewhere. It is not fetched: the body stays empty.
  const data = part?.body?.data;
  if (!data) return '';
  const charset = /charset\s*=\s*"?([A-Za-z0-9._:-]+)"?/i.exec(
    headerOf(part, 'content-type') ?? '',
  )?.[1];
  let text = decodeBytes(Buffer.from(data, 'base64url'), charset).slice(0, max);
  const last = text.charCodeAt(text.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) text = text.slice(0, -1);
  return text;
}

/** RFC 2047 encoded-words in a display name. A word that cannot be decoded is left as it is. */
function decodeWords(text: string): string {
  return text
    .replace(/(\?=)\s+(=\?)/g, '$1$2')
    .replace(
      /=\?([^?\s*]+)(?:\*[^?\s]*)?\?([bBqQ])\?([^?\s]*)\?=/g,
      (all: string, charset: string, encoding: string, data: string) => {
        try {
          const bytes =
            encoding.toLowerCase() === 'b'
              ? Buffer.from(data, 'base64')
              : Buffer.from(
                  data
                    .replace(/_/g, ' ')
                    .replace(/=([0-9A-Fa-f]{2})/g, (_match: string, hex: string) =>
                      String.fromCharCode(parseInt(hex, 16)),
                    ),
                  'latin1',
                );
          return new TextDecoder(charset, { fatal: true }).decode(bytes);
        } catch {
          return all;
        }
      },
    );
}

function cleanName(raw: string | undefined): string | null {
  if (raw === undefined) return null;
  let name = raw.trim();
  if (name.length >= 2 && name.startsWith('"') && name.endsWith('"')) name = name.slice(1, -1);
  name = decodeWords(name.replace(/\\(.)/g, '$1'))
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .trim()
    .slice(0, MAX_NAME_CHARS);
  return name === '' ? null : name;
}

const LOOSE_ADDRESS = /^[^\s@<>()",;:\\]+@[^\s@<>()",;:\\]+$/;

/** `"Name" <a@b>`, `Name <a@b>`, `<a@b>`, `a@b` and `a@b (Name)`. */
function parseFrom(value: string | undefined): { address: string; name: string | null } {
  const text = (value ?? '').trim();
  const angle = /^(.*)<([^<>]*)>$/s.exec(text);
  const bare = angle ? null : /^(\S+)(?:\s*\((.*)\))?$/s.exec(text);
  const address = (angle?.[2] ?? bare?.[1] ?? '').trim().toLowerCase();
  if (!LOOSE_ADDRESS.test(address)) return { address: '', name: null };
  return { address, name: cleanName(angle ? angle[1] : bare?.[2]) };
}

function isAutoSubmitted(payload: GmailPart | undefined): boolean {
  const auto = headerOf(payload, 'auto-submitted');
  if (auto !== undefined && (auto.split(';')[0] ?? '').trim().toLowerCase() !== 'no') return true;
  const precedence = headerOf(payload, 'precedence')?.trim().toLowerCase();
  if (precedence === 'bulk' || precedence === 'auto_reply' || precedence === 'junk') return true;
  return (
    headerOf(payload, 'x-autoreply') !== undefined ||
    headerOf(payload, 'x-autorespond') !== undefined
  );
}

/**
 * The domain an email really came from, or null. Anybody can write any sender: only what Gmail
 * found when the email arrived counts, and its finding is the topmost of these headers.
 */
function checkedDomain(payload: GmailPart | undefined): string | null {
  const said = parseFrom(headerOf(payload, 'from')).address.split('@')[1];
  const result = (headerOf(payload, 'authentication-results') ?? '').toLowerCase();
  if (!said || !/^\s*mx\.google\.com\s*;/.test(result) || !/;\s*dmarc=pass\b/.test(result)) {
    return null;
  }
  return /;\s*dmarc=pass\b[^;]*\bheader\.from=([a-z0-9.-]+)/.exec(result)?.[1] === said
    ? said
    : null;
}

const DOMAIN = /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/;
const isUnder = (domain: string, domains: readonly string[]) =>
  domains.some((one) => domain === one || domain.endsWith(`.${one}`));

function isBounce(payload: GmailPart | undefined, fromAddress: string): boolean {
  const local = fromAddress.split('@')[0];
  if (local === 'mailer-daemon' || local === 'postmaster') return true;
  const contentType = headerOf(payload, 'content-type') ?? '';
  return (
    /^\s*multipart\/report\s*(;|$)/i.test(contentType) &&
    /;\s*report-type\s*=\s*"?delivery-status"?\s*(;|$)/i.test(contentType)
  );
}

/**
 * Mail through the Gmail REST API, from the candidate's own mailbox.
 *
 * Sending never rests on Gmail's search alone. Before any request a row is committed
 * saying this send is starting. The Message-ID is a keyed hash of the mailbox and the
 * idempotency key. Then:
 *   - a send already known to have gone is answered from the record, with no request;
 *   - Gmail is asked for a message in Sent with that id; if it has one, nothing is sent;
 *   - only a first attempt posts the message. If the answer to that post is lost (no
 *     answer, a 5xx, an answer that cannot be read) the adapter throws
 *     `MailDeliveryUnknownError` and the row stays;
 *   - any later call that finds the row unfinished and nothing in Sent throws
 *     `MailDeliveryUnknownError` again. It never posts a second time.
 * So an ambiguous send resolves by checking, never by sending again. A send that Gmail
 * plainly refused (a 4xx) clears the row and may be tried afresh.
 *
 * The record can fail too. Once Gmail has the message, failing to note that is logged and
 * the send is still reported as gone: the next look finds it in Sent. When the row cannot
 * be written or read at the start, nothing says whether an earlier attempt went, so the
 * answer is `MailDeliveryUnknownError`.
 *
 * Reading: only `threads.get` for the one thread id given. There is no list or search
 * call on the reading side, only text/plain is read, and nothing a message points to is
 * fetched.
 *
 * Errors carry a status at most: never a token, an address, the mail or Gmail's reply.
 */
export class GmailMail implements MailPort {
  private readonly accessTokenFor: GmailMailOptions['accessTokenFor'];
  private readonly attempts: SendAttemptStore;
  private readonly secret: string;
  private readonly fetchFn: typeof globalThis.fetch | undefined;
  private readonly timeoutMs: number;
  private readonly baseUrl: string;
  private readonly onRefused: GmailMailOptions['onRefused'];

  constructor(options: GmailMailOptions) {
    this.accessTokenFor = options.accessTokenFor;
    this.attempts = options.attempts;
    this.secret = options.messageIdSecret;
    this.fetchFn = options.fetch;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.baseUrl = options.baseUrl ?? DEFAULT_BASE_URL;
    this.onRefused = options.onRefused;
  }

  async send(mail: OutboundMail): Promise<SentMail> {
    const requestedId = keyedMessageId(this.secret, mail.accountId, mail.idempotencyKey);
    // Built before anything else, so a mail that is refused causes no request at all.
    const mime = buildMimeMessage({
      fromName: mail.fromName,
      to: mail.to,
      cc: mail.cc,
      subject: mail.subject,
      bodyText: mail.bodyText,
      messageId: requestedId,
      ...(mail.inReplyTo !== undefined ? { inReplyTo: mail.inReplyTo } : {}),
      ...(mail.attachments !== undefined ? { attachments: mail.attachments } : {}),
    });

    // Written down, and committed, before anything is asked of Google.
    let attempt: Awaited<ReturnType<SendAttemptStore['begin']>>;
    try {
      attempt = await this.attempts.begin(mail.accountId, mail.idempotencyKey);
    } catch (error) {
      // Nothing goes now, but without the record an earlier attempt cannot be ruled out.
      getLogger().error('mail.attempt_not_started', { err: error });
      throw new MailDeliveryUnknownError();
    }
    if (attempt.done) return attempt.done;
    let session: Session;
    let earlier: SentMail | null;
    try {
      session = await this.open(mail);
      earlier = await this.findSent(session, mail.idempotencyKey, requestedId, attempt);
    } catch (error) {
      // An earlier attempt may have gone, and this call could not find out: still not known.
      if (!attempt.isFirst) throw new MailDeliveryUnknownError();
      // Nothing was handed over by this call, and it was the first: nothing is in doubt.
      await this.abandon(mail);
      throw error;
    }
    if (earlier) return earlier;

    // An earlier attempt was started and its end is not known. The search does not show
    // the message, but a search can lag. Sending now could send twice: do not.
    if (!attempt.isFirst) throw new MailDeliveryUnknownError();

    let sent;
    try {
      sent = await this.request(
        session,
        '/messages/send',
        {
          raw: Buffer.from(mime, 'utf8').toString('base64url'),
          ...(mail.threadId !== undefined ? { threadId: mail.threadId } : {}),
        },
        messageRefSchema,
      );
    } catch (error) {
      // A plain refusal (4xx): Gmail did not take it, and says so.
      const isRefused =
        error instanceof MailNotConnectedError ||
        error instanceof MailRefusedError ||
        // 408: the server gave up waiting. That is not a refusal.
        (error instanceof GmailRefusal && error.status < 500 && error.status !== 408);
      if (isRefused) {
        await this.abandon(mail);
        throw error;
      }
      // No answer, a server error, or an answer that cannot be read: it may have gone.
      // The first try keeps the plain words for the log; the kind of error says the rest.
      throw new MailDeliveryUnknownError(
        error instanceof GmailUnreachable ? error.message : undefined,
      );
    }
    return this.finish(session, mail.idempotencyKey, requestedId, sent);
  }

  /**
   * Set the attempt aside. If that fails the reason Gmail gave still stands; the row that is
   * left only makes a later send under this key check first and never post.
   */
  private async abandon(mail: OutboundMail): Promise<void> {
    try {
      await this.attempts.abandon(mail.accountId, mail.idempotencyKey);
    } catch (error) {
      getLogger().error('mail.attempt_not_cleared', { err: error });
    }
  }

  /**
   * Noting an attempt is what keeps the promise of a null answer: `send` posts only for the
   * first attempt under a key, and after this there has been one.
   */
  async lookUp(query: {
    accountId: number;
    mailboxId?: number | null;
    idempotencyKey: string;
  }): Promise<SentMail | null> {
    const attempt = await this.attempts.begin(query.accountId, query.idempotencyKey);
    if (attempt.done) return attempt.done;
    const requestedId = keyedMessageId(this.secret, query.accountId, query.idempotencyKey);
    return this.findSent(await this.open(query), query.idempotencyKey, requestedId, attempt);
  }

  private async open(query: { accountId: number; mailboxId?: number | null }): Promise<Session> {
    const wanted = query.mailboxId ? { mailboxId: query.mailboxId } : {};
    return {
      accountId: query.accountId,
      ...wanted,
      token: await this.token(query.accountId, query.mailboxId ? wanted : undefined),
    };
  }

  /**
   * The message with this id in Sent, noted as gone if it is there. Only a message we sent
   * counts: one that merely carries the id, in the inbox, is not ours.
   *
   * Gmail puts its own id in place of ours, so an earlier attempt is also looked for by the
   * boundary it was built with, among what was sent around that time. Of those messages only
   * the Content-Type is read.
   */
  private async findSent(
    session: Session,
    key: string,
    requestedId: string,
    attempt: SendAttempt,
  ): Promise<SentMail | null> {
    const found = await this.request(
      session,
      `/messages?q=rfc822msgid:${encodeURIComponent(requestedId.slice(1, -1))}&labelIds=SENT&maxResults=1`,
      undefined,
      searchSchema,
    );
    const first = found.messages?.[0];
    if (first) return this.finish(session, key, requestedId, first);
    if (attempt.isFirst) return null;

    const began = Math.floor(attempt.startedAt.getTime() / 1000);
    const near = await this.request(
      session,
      `/messages?q=${encodeURIComponent(`after:${began - 60} before:${began + SEND_WINDOW_SECONDS}`)}&labelIds=SENT&maxResults=50`,
      undefined,
      searchSchema,
    );
    const boundary = boundaryOf(requestedId);
    for (const message of near.messages ?? []) {
      const { payload } = await this.request(
        session,
        `/messages/${encodeURIComponent(message.id)}?format=metadata&metadataHeaders=Content-Type`,
        undefined,
        storedSchema,
      );
      const type = payload?.headers?.find((header) => header.name.toLowerCase() === 'content-type');
      if (type?.value.includes(boundary)) return this.finish(session, key, requestedId, message);
    }
    return null;
  }

  private async finish(
    session: Session,
    key: string,
    requestedId: string,
    ref: { id: string; threadId: string },
  ): Promise<SentMail> {
    const sent = {
      messageId: ref.id,
      threadId: ref.threadId,
      rfcMessageId: await this.storedMessageId(session, ref.id, requestedId),
    };
    try {
      await this.attempts.finish(session.accountId, key, sent);
    } catch (error) {
      // The mailbox has the message, whatever our own record says. Any error from here would
      // be read as "nothing was sent".
      getLogger().error('mail.attempt_not_finished', { err: error });
    }
    return sent;
  }

  /** The Message-ID Gmail stored for a message. Falls back to the one asked for. */
  private async storedMessageId(session: Session, id: string, requested: string): Promise<string> {
    if (!THREAD_ID.test(id)) return requested;
    try {
      const stored = await this.request(
        session,
        `/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=Message-ID`,
        undefined,
        storedSchema,
      );
      const value = stored.payload?.headers
        ?.find((header) => header.name.toLowerCase() === 'message-id')
        ?.value.trim();
      return value && MESSAGE_ID.test(value) ? value : requested;
    } catch {
      // The mailbox has the message; not being able to read it back changes nothing.
      return requested;
    }
  }

  async listThreadReplies(query: {
    accountId: number;
    mailboxId?: number | null;
    threadId: string;
    since?: Date;
  }): Promise<ThreadReply[]> {
    if (!THREAD_ID.test(query.threadId)) throw new Error('That is not a thread id.');
    const session = await this.open(query);
    let thread;
    try {
      thread = await this.request(
        session,
        `/threads/${encodeURIComponent(query.threadId)}?format=full`,
        undefined,
        threadSchema,
      );
    } catch (error) {
      // A thread the candidate deleted has no replies; it must not stop the others being read.
      if (error instanceof GmailRefusal && error.status === 404) return [];
      throw error;
    }
    const since = query.since?.getTime();
    const replies: ThreadReply[] = [];
    for (const message of thread.messages ?? []) {
      const labels = message.labelIds ?? [];
      // SENT is ours. A DRAFT is the candidate's own unsent text, not a reply either.
      if (labels.includes('SENT') || labels.includes('DRAFT')) continue;
      const receivedAt = Number(message.internalDate);
      if (since !== undefined && !(receivedAt > since)) continue;
      const from = parseFrom(headerOf(message.payload, 'from'));
      replies.push({
        messageId: message.id,
        from: from.address,
        fromName: from.name,
        receivedAt: new Date(receivedAt),
        bodyText: bodyTextOf(message.payload),
        isAutoSubmitted: isAutoSubmitted(message.payload),
        isBounce: isBounce(message.payload, from.address),
      });
    }
    return replies;
  }

  /**
   * Gmail's search picks the emails. Of each only the sender is read first, and the email itself
   * only once Gmail has vouched that it came from one of these domains.
   */
  async listSiteMail(query: {
    accountId: number;
    domains: readonly string[];
    since: Date;
    limit: number;
  }): Promise<SiteMail[]> {
    if (query.domains.length === 0) return [];
    if (!query.domains.every((domain) => DOMAIN.test(domain))) throw new Error('Not a domain.');
    const session = await this.open(query);
    const from = query.domains.map((domain) => `from:${domain}`).join(' ');
    const q = `{${from}} after:${Math.floor(query.since.getTime() / 1000)}`;
    const limit = Math.min(Math.max(1, Math.trunc(query.limit)), 50);
    const found = await this.request(
      session,
      `/messages?q=${encodeURIComponent(q)}&maxResults=${limit}`,
      undefined,
      searchSchema,
    );
    const mails: SiteMail[] = [];
    for (const { id } of found.messages ?? []) {
      if (!THREAD_ID.test(id)) continue;
      const head = await this.siteMessage(
        session,
        id,
        'format=metadata&metadataHeaders=From&metadataHeaders=Authentication-Results',
      );
      const domain = checkedDomain(head?.payload);
      if (!head || !domain || !isUnder(domain, query.domains)) continue;
      if (head.labelIds?.some((label) => ['SENT', 'DRAFT', 'SPAM', 'TRASH'].includes(label)))
        continue;
      const whole = await this.siteMessage(session, id, 'format=full');
      if (!whole) continue;
      mails.push({
        messageId: id,
        senderDomain: domain,
        receivedAt: new Date(Number(whole.internalDate)),
        bodyText: bodyTextOf(whole.payload),
        bodyHtml: bodyTextOf(whole.payload, 'text/html', MAX_HTML_CHARS),
      });
    }
    return mails;
  }

  /** Null for one that was deleted in between: it must not stop the others. */
  private async siteMessage(session: Session, id: string, how: string) {
    try {
      return await this.request(session, `/messages/${id}?${how}`, undefined, messageSchema);
    } catch (error) {
      if (error instanceof GmailRefusal && error.status === 404) return null;
      throw error;
    }
  }

  private async token(accountId: number, how?: TokenRequest): Promise<string> {
    const token = await this.accessTokenFor(accountId, how);
    if (typeof token !== 'string' || token === '') throw new MailNotConnectedError();
    return token;
  }

  /**
   * GET when there is no body, POST of JSON when there is. The token goes in the header
   * only. A 401 is answered by asking for a fresh token once and trying again.
   */
  private async request<T>(
    session: Session,
    path: string,
    body: Record<string, unknown> | undefined,
    schema: z.ZodType<T>,
  ): Promise<T> {
    let response = await this.fetchOnce(session.token, path, body);
    if (response.status === 401) {
      void response.body?.cancel().catch(() => undefined);
      // An access token lasts about an hour. A refused one is refreshed once; the request
      // it was refused for did nothing, so repeating it is safe.
      const { mailboxId, token: refused } = session;
      try {
        session.token = await this.token(session.accountId, {
          forceRefresh: true,
          refused,
          ...(mailboxId ? { mailboxId } : {}),
        });
      } catch (error) {
        if (error instanceof MailNotConnectedError) throw error;
        // Certain that nothing was done: Gmail had refused the request itself.
        throw new GmailRefusal(401, 'Google could not renew the connection. Try again later.');
      }
      response = await this.fetchOnce(session.token, path, body);
    }
    if (!response.ok) {
      const { status } = response;
      if (status === 401) {
        void response.body?.cancel().catch(() => undefined);
        await this.onRefused?.(session.accountId, session.token);
        throw new MailNotConnectedError();
      }
      if (status === 403 || status === 429) {
        // Gmail uses 403 for "no permission", "too many requests" and "switched off".
        const given = await this.reasonsOf(response);
        const says = (known: Set<string>) => given.some((reason) => known.has(reason));
        if (status === 429 || says(LIMIT_REASONS)) {
          throw new GmailRefusal(status, 'Gmail is busy. Try again later.');
        }
        if (says(NOT_SWITCHED_ON)) {
          throw new GmailRefusal(status, 'The Gmail API is not switched on for this app.');
        }
        if (!says(NO_PERMISSION)) throw new MailRefusedError();
        await this.onRefused?.(session.accountId, session.token);
        throw new MailNotConnectedError();
      }
      void response.body?.cancel().catch(() => undefined);
      throw new GmailRefusal(status);
    }
    let json: unknown;
    try {
      json = await response.json();
    } catch {
      throw new GmailUnreadable();
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) throw new GmailUnreadable();
    return parsed.data;
  }

  /** Reads only the reason codes of an error answer, and only to compare them to a list. */
  private async reasonsOf(response: Response): Promise<string[]> {
    try {
      const { error } = errorSchema.parse(await response.json());
      return [...(error.errors ?? []), ...(error.details ?? [])].flatMap(({ reason }) =>
        reason ? [reason] : [],
      );
    } catch {
      return [];
    }
  }

  private async fetchOnce(
    token: string,
    path: string,
    body: Record<string, unknown> | undefined,
  ): Promise<Response> {
    try {
      return await (this.fetchFn ?? globalThis.fetch)(`${this.baseUrl}${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        redirect: 'error',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      // The cause is dropped on purpose: it could quote the request.
      throw new GmailUnreachable();
    }
  }
}
