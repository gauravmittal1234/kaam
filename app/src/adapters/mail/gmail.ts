/*
 * ============================================================================
 * NOT VERIFIED: written against Google's published Gmail REST API and exercised
 * only against a fake fetch. It has never talked to Gmail: there is no Google
 * Cloud project.
 * ============================================================================
 */
import { z } from 'zod';
import {
  MailNotConnectedError,
  type MailPort,
  type OutboundMail,
  type SentMail,
  type ThreadReply,
} from '@/ports/mail';
import { buildMimeMessage, deterministicMessageId } from './mime';

const BASE_URL = 'https://gmail.googleapis.com/gmail/v1/users/me';
const DEFAULT_TIMEOUT_MS = 20_000;
const MAX_BODY_CHARS = 50_000;
const MAX_NAME_CHARS = 200;
/** Gmail ids are short hex strings. Anything else never reaches a URL. */
const THREAD_ID = /^[A-Za-z0-9_-]{1,128}$/;
const UNREADABLE = 'Gmail sent an answer that could not be read.';

export interface GmailMailOptions {
  /**
   * A current access token for that candidate's mailbox. Rejects (with
   * `MailNotConnectedError`) when the mailbox is not connected; that passes through unchanged.
   */
  accessTokenFor: (accountId: number) => Promise<string>;
  fetch?: typeof globalThis.fetch;
  /** Default 20 s, for each request. */
  timeoutMs?: number;
}

const idSchema = z.string().min(1);
const messageRefSchema = z.object({ id: idSchema, threadId: idSchema });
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
 * Sending: the Message-ID is made from the idempotency key, and Gmail is first asked
 * whether a message with that id is already in the mailbox. If so nothing is sent and
 * the ids of the first send are returned.
 *
 * Reading: only `threads.get` for the one thread id given. There is no list or search
 * call on the reading side, only text/plain is read, and nothing a message points to is
 * fetched.
 *
 * Errors carry a status at most: never a token, an address, the mail or Gmail's reply.
 */
export class GmailMail implements MailPort {
  private readonly accessTokenFor: (accountId: number) => Promise<string>;
  private readonly fetchFn: typeof globalThis.fetch | undefined;
  private readonly timeoutMs: number;

  constructor(options: GmailMailOptions) {
    this.accessTokenFor = options.accessTokenFor;
    this.fetchFn = options.fetch;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  async send(mail: OutboundMail): Promise<SentMail> {
    const rfcMessageId = deterministicMessageId(mail.idempotencyKey);
    // Built before anything else, so a mail that is refused causes no request at all.
    const mime = buildMimeMessage({
      fromName: mail.fromName,
      to: mail.to,
      cc: mail.cc,
      subject: mail.subject,
      bodyText: mail.bodyText,
      messageId: rfcMessageId,
      ...(mail.inReplyTo !== undefined ? { inReplyTo: mail.inReplyTo } : {}),
      ...(mail.attachments !== undefined ? { attachments: mail.attachments } : {}),
    });
    const token = await this.token(mail.accountId);

    const bareId = encodeURIComponent(rfcMessageId.slice(1, -1));
    const earlier = await this.request(
      token,
      `/messages?q=rfc822msgid:${bareId}&maxResults=1`,
      undefined,
      searchSchema,
    );
    const first = earlier.messages?.[0];
    if (first) return { messageId: first.id, threadId: first.threadId, rfcMessageId };

    const sent = await this.request(
      token,
      '/messages/send',
      {
        raw: Buffer.from(mime, 'utf8').toString('base64url'),
        ...(mail.threadId !== undefined ? { threadId: mail.threadId } : {}),
      },
      messageRefSchema,
    );
    return { messageId: sent.id, threadId: sent.threadId, rfcMessageId };
  }

  async listThreadReplies(query: {
    accountId: number;
    threadId: string;
    since?: Date;
  }): Promise<ThreadReply[]> {
    if (!THREAD_ID.test(query.threadId)) throw new Error('That is not a thread id.');
    const token = await this.token(query.accountId);
    const thread = await this.request(
      token,
      `/threads/${encodeURIComponent(query.threadId)}?format=full`,
      undefined,
      threadSchema,
    );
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

  private async token(accountId: number): Promise<string> {
    const token = await this.accessTokenFor(accountId);
    if (typeof token !== 'string' || token === '') throw new MailNotConnectedError();
    return token;
  }

  /** GET when there is no body, POST of JSON when there is. The token goes in the header only. */
  private async request<T>(
    token: string,
    path: string,
    body: Record<string, unknown> | undefined,
    schema: z.ZodType<T>,
  ): Promise<T> {
    let response: Response;
    try {
      response = await (this.fetchFn ?? globalThis.fetch)(`${BASE_URL}${path}`, {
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
      throw new Error('Gmail could not be reached.');
    }
    if (!response.ok) {
      void response.body?.cancel().catch(() => undefined);
      if (response.status === 401 || response.status === 403) throw new MailNotConnectedError();
      throw new Error(`Gmail answered ${response.status}.`);
    }
    let json: unknown;
    try {
      json = await response.json();
    } catch {
      throw new Error(UNREADABLE);
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) throw new Error(UNREADABLE);
    return parsed.data;
  }
}
