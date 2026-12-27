import { and, eq, isNull, sql } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { mailSendAttempts } from '@/lib/db/schema';
import type { SentMail } from '@/ports/mail';
import type { SendAttempt, SendAttemptStore } from './gmail';

/**
 * Sends in flight, kept in `mail_send_attempts`. Every statement here runs on its own and
 * is committed when it returns: the record must outlive the process that wrote it.
 */
export class DbSendAttempts implements SendAttemptStore {
  async begin(accountId: number, key: string): Promise<SendAttempt> {
    const db = getDb();
    // The unique index on live rows decides who is first, also between two workers.
    const inserted = await db
      .insert(mailSendAttempts)
      .values({ userId: accountId, idempotencyKey: key })
      .onConflictDoNothing({
        target: [mailSendAttempts.userId, mailSendAttempts.idempotencyKey],
        where: sql`deleted_at IS NULL`,
      })
      .returning({ startedAt: mailSendAttempts.createdAt });
    if (inserted[0]) return { isFirst: true, startedAt: inserted[0].startedAt, done: null };
    const [row] = await db
      .select({
        startedAt: mailSendAttempts.createdAt,
        finishedAt: mailSendAttempts.finishedAt,
        messageId: mailSendAttempts.providerMessageId,
        threadId: mailSendAttempts.providerThreadId,
        rfcMessageId: mailSendAttempts.rfcMessageId,
      })
      .from(mailSendAttempts)
      .where(this.live(accountId, key))
      .limit(1);
    const done =
      row?.finishedAt && row.messageId && row.threadId
        ? { messageId: row.messageId, threadId: row.threadId, rfcMessageId: row.rfcMessageId }
        : null;
    // Set aside between the two statements: treated as begun now.
    return { isFirst: false, startedAt: row?.startedAt ?? new Date(), done };
  }

  async finish(accountId: number, key: string, sent: SentMail): Promise<void> {
    const now = new Date();
    await getDb()
      .update(mailSendAttempts)
      .set({
        finishedAt: now,
        providerMessageId: sent.messageId.slice(0, 255),
        providerThreadId: sent.threadId.slice(0, 255),
        rfcMessageId: sent.rfcMessageId?.slice(0, 300) ?? null,
        updatedAt: now,
      })
      .where(and(this.live(accountId, key), isNull(mailSendAttempts.finishedAt)));
  }

  async abandon(accountId: number, key: string): Promise<void> {
    const now = new Date();
    // A finished attempt is never set aside: the mailbox has that message.
    await getDb()
      .update(mailSendAttempts)
      .set({ deletedAt: now, updatedAt: now })
      .where(and(this.live(accountId, key), isNull(mailSendAttempts.finishedAt)));
  }

  private live(accountId: number, key: string) {
    return and(
      eq(mailSendAttempts.userId, accountId),
      eq(mailSendAttempts.idempotencyKey, key),
      isNull(mailSendAttempts.deletedAt),
    );
  }
}
