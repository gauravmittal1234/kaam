import { randomBytes } from 'node:crypto';
import { and, asc, desc, eq, gt } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/lib/db';
import { devMailboxMessages, users } from '@/lib/db/schema';
import type { MailPort, OutboundMail, SentMail, ThreadReply } from '@/ports/mail';

/**
 * The development mailbox for candidate mail. "Sending" stores the message in
 * `dev_mailbox_messages`; nothing leaves the machine. Replies are simulated from
 * /dev/mailbox. Production refuses to start with this adapter.
 */

const storedAttachment = z.object({
  filename: z.string(),
  contentType: z.string(),
  size: z.number(),
  /** Only for text files, so the development page can show them. */
  text: z.string().nullable(),
});
const storedAttachments = z.array(storedAttachment).catch([]);
export type DevAttachment = z.infer<typeof storedAttachment>;

const MAX_ATTACHMENT_TEXT = 200_000;
const newId = (prefix: string) => `${prefix}-${randomBytes(12).toString('hex')}`;
const list = (value: string) => (value === '' ? [] : value.split(','));

export class DevMailboxMail implements MailPort {
  async send(mail: OutboundMail): Promise<SentMail> {
    const db = getDb();
    const [account] = await db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, mail.accountId))
      .limit(1);
    if (!account) throw new Error('The development mailbox has no such account.');
    const messageId = newId('dev-msg');
    const [inserted] = await db
      .insert(devMailboxMessages)
      .values({
        accountUserId: mail.accountId,
        direction: 'out',
        idempotencyKey: mail.idempotencyKey,
        messageId,
        threadId: mail.threadId ?? newId('dev-thread'),
        rfcMessageId: `<${messageId}@dev.rolish.invalid>`,
        inReplyTo: mail.inReplyTo ?? null,
        fromAddress: account.email,
        fromName: mail.fromName ?? null,
        toAddresses: mail.to.join(','),
        ccAddresses: mail.cc.join(','),
        subject: mail.subject.slice(0, 300),
        body: mail.bodyText,
        attachments: (mail.attachments ?? []).map((file): DevAttachment => ({
          filename: file.filename,
          contentType: file.contentType,
          size: file.content.byteLength,
          text: file.contentType.startsWith('text/')
            ? new TextDecoder().decode(file.content).slice(0, MAX_ATTACHMENT_TEXT)
            : null,
        })),
      })
      // The same key is the same message: nothing is stored the second time.
      .onConflictDoNothing({ target: devMailboxMessages.idempotencyKey })
      .returning();
    const row =
      inserted ??
      (
        await db
          .select()
          .from(devMailboxMessages)
          .where(eq(devMailboxMessages.idempotencyKey, mail.idempotencyKey))
          .limit(1)
      )[0];
    if (!row) throw new Error('The development mailbox could not store the message.');
    return { messageId: row.messageId, threadId: row.threadId, rfcMessageId: row.rfcMessageId };
  }

  /** "Sending" here is one insert, so a send is never in doubt and a null answer is final. */
  async lookUp(query: { accountId: number; idempotencyKey: string }): Promise<SentMail | null> {
    const [row] = await getDb()
      .select({
        messageId: devMailboxMessages.messageId,
        threadId: devMailboxMessages.threadId,
        rfcMessageId: devMailboxMessages.rfcMessageId,
      })
      .from(devMailboxMessages)
      .where(
        and(
          eq(devMailboxMessages.accountUserId, query.accountId),
          eq(devMailboxMessages.idempotencyKey, query.idempotencyKey),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  async listThreadReplies(query: {
    accountId: number;
    threadId: string;
    since?: Date;
  }): Promise<ThreadReply[]> {
    const rows = await getDb()
      .select()
      .from(devMailboxMessages)
      .where(
        and(
          eq(devMailboxMessages.accountUserId, query.accountId),
          eq(devMailboxMessages.threadId, query.threadId),
          eq(devMailboxMessages.direction, 'in'),
          ...(query.since ? [gt(devMailboxMessages.createdAt, query.since)] : []),
        ),
      )
      .orderBy(asc(devMailboxMessages.id))
      .limit(200);
    return rows.map((row) => ({
      messageId: row.messageId,
      from: row.fromAddress,
      fromName: row.fromName,
      receivedAt: row.createdAt,
      bodyText: row.body,
      isAutoSubmitted: row.isAutoSubmitted,
      isBounce: row.isBounce,
    }));
  }
}

export interface DevMailboxEntry {
  id: number;
  direction: 'out' | 'in';
  threadId: string;
  fromAddress: string;
  fromName: string | null;
  to: string[];
  cc: string[];
  subject: string;
  body: string;
  attachments: DevAttachment[];
  isAutoSubmitted: boolean;
  isBounce: boolean;
  createdAt: Date;
}

/** For /dev/mailbox: the newest stored mail, sent and simulated. */
export async function listDevMailbox(options: { limit?: number } = {}): Promise<DevMailboxEntry[]> {
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 200);
  const rows = await getDb()
    .select()
    .from(devMailboxMessages)
    .orderBy(desc(devMailboxMessages.id))
    .limit(limit);
  return rows.map((row) => ({
    id: row.id,
    direction: row.direction,
    threadId: row.threadId,
    fromAddress: row.fromAddress,
    fromName: row.fromName,
    to: list(row.toAddresses),
    cc: list(row.ccAddresses),
    subject: row.subject,
    body: row.body,
    attachments: storedAttachments.parse(row.attachments),
    isAutoSubmitted: row.isAutoSubmitted,
    isBounce: row.isBounce,
    createdAt: row.createdAt,
  }));
}

export const DEV_REPLY_KINDS = ['reply', 'auto_reply', 'bounce'] as const;
export type DevReplyKind = (typeof DEV_REPLY_KINDS)[number];

/**
 * Development tool: pretend the first recipient of a sent message answered on its thread.
 * Returns whose mailbox it was and the thread, so the caller can ask for a look at it.
 */
export async function simulateDevReply(
  sentId: number,
  reply: { body: string; kind?: DevReplyKind },
): Promise<{ accountUserId: number; threadId: string }> {
  const db = getDb();
  const [sent] = await db
    .select()
    .from(devMailboxMessages)
    .where(and(eq(devMailboxMessages.id, sentId), eq(devMailboxMessages.direction, 'out')))
    .limit(1);
  const recipient = sent ? list(sent.toAddresses)[0] : undefined;
  if (!sent || !recipient) throw new Error('That sent message was not found.');
  const kind = reply.kind ?? 'reply';
  const domain = recipient.slice(recipient.lastIndexOf('@') + 1);
  await db.insert(devMailboxMessages).values({
    accountUserId: sent.accountUserId,
    direction: 'in',
    messageId: newId('dev-msg'),
    threadId: sent.threadId,
    inReplyTo: sent.rfcMessageId,
    fromAddress: kind === 'bounce' ? `mailer-daemon@${domain}` : recipient,
    fromName: kind === 'bounce' ? 'Mail Delivery Subsystem' : null,
    toAddresses: sent.fromAddress,
    subject: `Re: ${sent.subject}`.slice(0, 300),
    body: reply.body,
    isAutoSubmitted: kind === 'auto_reply',
    isBounce: kind === 'bounce',
  });
  return { accountUserId: sent.accountUserId, threadId: sent.threadId };
}
