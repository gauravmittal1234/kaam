import { and, eq, isNull } from 'drizzle-orm';
import { recordAudit } from '@/lib/audit';
import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db';
import { sessions, users, type User } from '@/lib/db/schema';
import { errors } from '@/lib/errors';
import { enqueueIn } from '@/lib/jobs/queue';
import { getLogger } from '@/lib/logger';
import { getPorts } from '@/ports/registry';
import { lockFor } from '@/lib/auth/service';
import { assertNoWayBack, spendDeletionCode } from './confirm';
import { ACCOUNT_ERASE_JOB, REGISTRATION_KEPT_DAYS } from './constants';
import { closedAccounts } from './schema';

const DAY_MS = 24 * 60 * 60 * 1000;
/** A failed step is tried again for about a day; the hourly upkeep goes on after that. */
const ERASE_ATTEMPTS = 10;

/** No mail can ever reach it: `.invalid` is reserved for names that do not exist. */
const closedAddress = (userId: number) => `closed-${userId}@account.invalid`;

/** Close the caller's own account, given the code sent to its address. Cannot be undone. */
export async function deleteAccount(
  user: Pick<User, 'id' | 'email'>,
  code: unknown,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  await spendDeletionCode(user, code, { now });
  await getDb().transaction(async (tx) => {
    // Not in the middle of a change of the address, or of taking one back.
    await lockFor(tx, `change-email:${user.id}`);
    await assertNoWayBack(tx, user.id, now);
    const [row] = await tx
      .select()
      .from(users)
      .where(and(eq(users.id, user.id), isNull(users.deletedAt)))
      .for('update');
    if (!row) throw errors.unauthenticated();
    await tx.insert(closedAccounts).values({
      userId: row.id,
      kind: row.kind,
      email: row.email,
      displayName: row.displayName,
      closedAt: now,
      keepUntil: new Date(now.getTime() + REGISTRATION_KEPT_DAYS * DAY_MS),
    });
    await tx
      .update(users)
      .set({ email: closedAddress(row.id), displayName: null, deletedAt: now, updatedAt: now })
      .where(eq(users.id, row.id));
    await tx
      .update(sessions)
      .set({ revokedAt: now, updatedAt: now })
      .where(and(eq(sessions.userId, row.id), isNull(sessions.revokedAt)));
    await recordAudit(
      {
        actorUserId: row.id,
        action: 'account.deleted',
        subjectType: 'user',
        subjectId: row.id,
        detail: { kind: row.kind },
      },
      tx,
    );
    await enqueueIn(tx, ACCOUNT_ERASE_JOB, { userId: row.id }, { maxAttempts: ERASE_ATTEMPTS });
  });
  const { appName } = getConfig();
  await getPorts()
    .notify.send({
      channel: 'email',
      to: user.email,
      subject: `Your ${appName} account is deleted`,
      body: `Your ${appName} account is closed, and your data is being erased now.\n\nWe keep your email address and name for ${REGISTRATION_KEPT_DAYS} days because Indian law asks us to, and then erase them too. Records of payments stay without your name.\n\nEmails you sent from your own mailbox are still there and with the people you sent them to. If you had connected Gmail, you can check that ${appName} is gone at https://myaccount.google.com/connections`,
    })
    .catch((error: unknown) => getLogger().warn('account.notice_failed', { err: error }));
}

/** For work that may still be waiting when someone leaves. */
export async function isAccountOpen(userId: number): Promise<boolean> {
  const [row] = await getDb()
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .limit(1);
  return row !== undefined;
}
