import { desc } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { devMail, type DevMail } from '@/lib/db/schema';
import type { Notice, NotifyPort } from '@/ports/notify';

/** Stores notices in the `dev_mail` table instead of sending them. Read them at /dev/mailbox. */
export class DevMailboxNotify implements NotifyPort {
  async send(notice: Notice): Promise<void> {
    await getDb()
      .insert(devMail)
      .values({
        channel: notice.channel,
        toAddress: notice.to.trim().toLowerCase(),
        subject: notice.subject.slice(0, 300),
        body: notice.body,
      });
  }
}

export async function listDevMail(options: { limit?: number } = {}): Promise<DevMail[]> {
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 200);
  return getDb()
    .select()
    .from(devMail)
    .orderBy(desc(devMail.createdAt), desc(devMail.id))
    .limit(limit);
}
