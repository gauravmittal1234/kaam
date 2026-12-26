/*
 * ============================================================================
 * NOT VERIFIED: written against Google's published Gmail REST API and exercised
 * only against a fake fetch. It has never talked to Gmail: there is no Google
 * Cloud project.
 * ============================================================================
 */
import { createHmac } from 'node:crypto';
import { z } from 'zod';
import {
  MailDeliveryUnknownError,
  MailNotConnectedError,
  type MailPort,
  type OutboundMail,
  type SentMail,
  type ThreadReply,
} from '@/ports/mail';
import { buildMimeMessage } from './mime';

const BASE_URL = 'https://gmail.googleapis.com/gmail/v1/users/me';
const DEFAULT_TIMEOUT_MS = 20_000;
const MAX_BODY_CHARS = 50_000;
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
   * before; `done` holds what that one ended with, if it is known to have gone.
   */
  begin(accountId: number, key: string): Promise<{ isFirst: boolean; done: SentMail | null }>;
  /** The mailbox has the message. */
  finish(accountId: number, key: string, sent: SentMail): Promise<void>;
  /** It is certain that nothing went: a later send under this key may start afresh. */
  abandon(accountId: number, key: string): Promise<void>;
}

export interface GmailMailOptions {
  /**
   * A current access token for that candidate's mailbox. Rejects (with
   * `MailNotConnectedError`) when the mailbox is not connected; that passes through unchanged.
   * Called a second time with `forceRefresh` when Gmail refuses the first token.
   */
  accessTokenFor: (accountId: number, how?: { forceRefresh?: boolean }) => Promise<string>;
  /** Where sends in flight are written down. */
  attempts: SendAttemptStore;
  /** A server-side secret. Message-IDs are derived from it, so nobody outside can work one out. */
  messageIdSecret: string;
  fetch?: typeof globalThis.fetch;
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
  return `<rolish-${mac.slice(0, 32)}@mail.rolish.invalid>`;
}

/** Gmail's own words for "too many requests". Nothing else of an error answer is read. */
const LIMIT_REASONS = new Set([
  'rateLimitExceeded',
  'userRateLimitExceeded',
  'dailyLimitExceeded',
  'quotaExceeded',
]);
const errorSchema = z.object({
  error: z.object({ errors: z.array(z.object({ reason: z.string().optional() })).optional() }),
});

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

const idSchema = z.string().min(1);
const messageRefSchema = z.object({ id: idSchema, threadId: idSchema });
const storedSchema = z.object({
  payload: z
    .object({ headers: z.array(z.object({ name: z.string(), value: z.string() })).optional() })
    .optional(),
});
/** One `<…>` with no spaces: what a Message-ID header holds. */
const MESSAGE_ID = /^<[\x21-\x3b\x3d\x3f-\x7e]{1,250}>$/;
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

const threadSchema = z.object({
  messages: z
    .array(
      z.object({
        id: idSchema,
        labelIds: z.array(z.string()).optional(),
        /** Epoch milliseconds, as a string. */
        internalDate: z.string().regex(/^\d{1,15}$/),
        payload: partSchema.optional(),
      }),
    )
    .optional(),
});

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

/** The first text/plain part that is not an attached file. HTML parts are never read. */
function findPlainText(part: GmailPart | undefined, depth = 0): GmailPart | undefined {
  if (!part || depth > 20) return undefined;
  if (part.mimeType?.toLowerCase() === 'text/plain' && !part.filename) return part;
  for (const child of part.parts ?? []) {
    const found = findPlainText(child, depth + 1);
    if (found) return found;
  }
  return undefined;
}

function bodyTextOf(payload: GmailPart | undefined): string {
  const part = findPlainText(payload);
  // No data means Gmail keeps the text elsewhere. It is not fetched: the body stays empty.
  const data = part?.body?.data;
  if (!data) return '';
  const charset = /charset\s*=\s*"?([A-Za-z0-9._:-]+)"?/i.exec(
    headerOf(part, 'content-type') ?? '',
  )?.[1];
  let text = decodeBytes(Buffer.from(data, 'base64url'), charset).slice(0, MAX_BODY_CHARS);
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

  constructor(options: GmailMailOptions) {
    this.accessTokenFor = options.accessTokenFor;
    this.attempts = options.attempts;
    this.secret = options.messageIdSecret;
    this.fetchFn = options.fetch;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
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
    const session = { accountId: mail.accountId, token: await this.token(mail.accountId) };

    // Written down, and committed, before anything is asked of Gmail.
    const attempt = await this.attempts.begin(mail.accountId, mail.idempotencyKey);
    if (attempt.done) return attempt.done;
    const done = async (ref: { id: string; threadId: string }): Promise<SentMail> => {
      const sent = {
        messageId: ref.id,
        threadId: ref.threadId,
        rfcMessageId: await this.storedMessageId(session, ref.id, requestedId),
      };
      await this.attempts.finish(mail.accountId, mail.idempotencyKey, sent);
      return sent;
    };

    // Is it already in Sent? Only a message we sent counts: one that merely carries the
    // id, in the inbox, is not ours.
    let earlier;
    try {
      earlier = await this.request(
        session,
        `/messages?q=rfc822msgid:${encodeURIComponent(requestedId.slice(1, -1))}&labelIds=SENT&maxResults=1`,
        undefined,
        searchSchema,
      );
    } catch (error) {
      // Nothing was handed over by this call. If it was the first, nothing is in doubt.
      if (attempt.isFirst) await this.attempts.abandon(mail.accountId, mail.idempotencyKey);
      throw error;
    }
    const first = earlier.messages?.[0];
    if (first) return done(first);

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
        (error instanceof GmailRefusal && error.status < 500);
      if (isRefused) {
        await this.attempts.abandon(mail.accountId, mail.idempotencyKey);
        throw error;
      }
      // No answer, a server error, or an answer that cannot be read: it may have gone.
      // The first try keeps the plain words for the log; the kind of error says the rest.
      throw new MailDeliveryUnknownError(
        error instanceof GmailUnreachable ? error.message : undefined,
      );
    }
    return done(sent);
  }

  /** The Message-ID Gmail stored for a message. Falls back to the one asked for. */
  private async storedMessageId(
    session: { accountId: number; token: string },
    id: string,
    requested: string,
  ): Promise<string> {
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
    threadId: string;
    since?: Date;
  }): Promise<ThreadReply[]> {
    if (!THREAD_ID.test(query.threadId)) throw new Error('That is not a thread id.');
    const session = { accountId: query.accountId, token: await this.token(query.accountId) };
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

  private async token(accountId: number, how?: { forceRefresh?: boolean }): Promise<string> {
    const token = await this.accessTokenFor(accountId, how);
    if (typeof token !== 'string' || token === '') throw new MailNotConnectedError();
    return token;
  }

  /**
   * GET when there is no body, POST of JSON when there is. The token goes in the header
   * only. A 401 is answered by asking for a fresh token once and trying again.
   */
  private async request<T>(
    session: { accountId: number; token: string },
    path: string,
    body: Record<string, unknown> | undefined,
    schema: z.ZodType<T>,
  ): Promise<T> {
    let response = await this.fetchOnce(session.token, path, body);
    if (response.status === 401) {
      void response.body?.cancel().catch(() => undefined);
      // An access token lasts about an hour. A refused one is refreshed once; the request
      // it was refused for did nothing, so repeating it is safe.
      session.token = await this.token(session.accountId, { forceRefresh: true });
      response = await this.fetchOnce(session.token, path, body);
    }
    if (!response.ok) {
      const { status } = response;
      if (status === 401) {
        void response.body?.cancel().catch(() => undefined);
        throw new MailNotConnectedError();
      }
      if (status === 403 || status === 429) {
        // Gmail uses 403 both for "no permission" and for "too many requests".
        const isLimit = status === 429 || (await this.isLimitError(response));
        if (!isLimit) throw new MailNotConnectedError();
        throw new GmailRefusal(status, 'Gmail is busy. Try again later.');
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
  private async isLimitError(response: Response): Promise<boolean> {
    try {
      const parsed = errorSchema.safeParse(await response.json());
      return (
        parsed.success &&
        (parsed.data.error.errors ?? []).some((item) => LIMIT_REASONS.has(item.reason ?? ''))
      );
    } catch {
      return false;
    }
  }

  private async fetchOnce(
    token: string,
    path: string,
    body: Record<string, unknown> | undefined,
  ): Promise<Response> {
    try {
      return await (this.fetchFn ?? globalThis.fetch)(`${BASE_URL}${path}`, {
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
