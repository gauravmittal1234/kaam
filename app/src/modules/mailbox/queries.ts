import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { getDb, type DbOrTx } from '@/lib/db';
import { mailboxConnectAttempts, mailboxes, sessions, users } from '@/lib/db/schema';

/** All database access for mailboxes. Everything takes the owner's user id. */

export type MailboxRow = typeof mailboxes.$inferSelect;
export type AttemptRow = typeof mailboxConnectAttempts.$inferSelect;

export function inTransaction<T>(work: (tx: DbOrTx) => Promise<T>): Promise<T> {
  return getDb().transaction(work);
}

export async function lockKey(tx: DbOrTx, key: string): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
}

const live = (userId: number) =>
  and(eq(mailboxes.userId, userId), isNull(mailboxes.disconnectedAt));

export async function loadLiveMailbox(
  userId: number,
  tx: DbOrTx = getDb(),
): Promise<MailboxRow | null> {
  const [row] = await tx.select().from(mailboxes).where(live(userId)).limit(1);
  return row ?? null;
}

/** The address someone signs in with, or null once the account is gone. */
export async function loadEmail(userId: number): Promise<string | null> {
  const [row] = await getDb()
    .select({ email: users.email })
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .limit(1);
  return row?.email ?? null;
}

/** The row is held until the transaction ends: a refresh and a disconnect take turns here. */
export async function lockLiveMailbox(tx: DbOrTx, userId: number): Promise<MailboxRow | null> {
  const [row] = await tx.select().from(mailboxes).where(live(userId)).limit(1).for('update');
  return row ?? null;
}

/** Whose live mailbox an address is, or null. */
export async function ownerOfAddress(tx: DbOrTx, address: string): Promise<number | null> {
  const [row] = await tx
    .select({ userId: mailboxes.userId })
    .from(mailboxes)
    .where(and(eq(mailboxes.address, address), isNull(mailboxes.disconnectedAt)))
    .limit(1);
  return row?.userId ?? null;
}

/** Connect, or connect again: one row per person and address. */
export async function upsertMailbox(
  tx: DbOrTx,
  values: Pick<
    MailboxRow,
    | 'userId'
    | 'address'
    | 'refreshTokenSealed'
    | 'accessTokenSealed'
    | 'accessTokenExpiresAt'
    | 'connectedAt'
  >,
): Promise<number> {
  const { userId, address, ...rest } = values;
  const state = {
    ...rest,
    status: 'connected' as const,
    disconnectedAt: null,
    reconnectToldAt: null,
  };
  const [row] = await tx
    .insert(mailboxes)
    .values({ userId, address, ...state })
    .onConflictDoUpdate({
      target: [mailboxes.userId, mailboxes.address],
      set: { ...state, updatedAt: new Date() },
    })
    .returning({ id: mailboxes.id });
  return (row as { id: number }).id;
}

export async function updateMailbox(
  tx: DbOrTx,
  id: number,
  patch: Partial<Omit<MailboxRow, 'id' | 'userId' | 'address' | 'createdAt'>>,
): Promise<void> {
  await tx
    .update(mailboxes)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(mailboxes.id, id));
}

/** The id of a person's own live session, from the hash of its cookie. */
export async function findSessionId(userId: number, tokenHash: string): Promise<number | null> {
  const [row] = await getDb()
    .select({ id: sessions.id })
    .from(sessions)
    .where(
      and(
        eq(sessions.tokenHash, tokenHash),
        eq(sessions.userId, userId),
        isNull(sessions.revokedAt),
      ),
    )
    .limit(1);
  return row?.id ?? null;
}

export async function countAttemptsSince(tx: DbOrTx, userId: number, since: Date): Promise<number> {
  const [row] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(mailboxConnectAttempts)
    .where(
      and(eq(mailboxConnectAttempts.userId, userId), gt(mailboxConnectAttempts.createdAt, since)),
    );
  return row?.count ?? 0;
}

export async function insertAttempt(
  tx: DbOrTx,
  values: Pick<
    AttemptRow,
    'userId' | 'sessionId' | 'stateHash' | 'codeChallenge' | 'returnTo' | 'expiresAt' | 'createdAt'
  >,
): Promise<void> {
  await tx.insert(mailboxConnectAttempts).values(values);
}

/** Use an attempt up. One statement, so of two answers with the same state only one gets it. */
export async function takeAttempt(
  userId: number,
  sessionId: number,
  stateHash: string,
  now: Date,
): Promise<AttemptRow | null> {
  const [row] = await getDb()
    .update(mailboxConnectAttempts)
    .set({ usedAt: now, updatedAt: now })
    .where(
      and(
        eq(mailboxConnectAttempts.stateHash, stateHash),
        eq(mailboxConnectAttempts.userId, userId),
        eq(mailboxConnectAttempts.sessionId, sessionId),
        isNull(mailboxConnectAttempts.usedAt),
        gt(mailboxConnectAttempts.expiresAt, now),
      ),
    )
    .returning();
  return row ?? null;
}

/**
 * Whether this mailbox is still connected, and hold it so until the transaction ends. A
 * disconnect waits for that; one that came first makes this false.
 */
export async function holdConnected(
  tx: DbOrTx,
  userId: number,
  mailboxId: number,
): Promise<boolean> {
  const [row] = await tx
    .select({ id: mailboxes.id })
    .from(mailboxes)
    .where(and(eq(mailboxes.id, mailboxId), live(userId)))
    .limit(1)
    .for('share');
  return row !== undefined;
}

/**
 * Take on telling the owner of this mailbox that its connection ended. Null when they were
 * told, or have connected again since: then nobody is written to.
 */
export async function claimEndedNotice(mailboxId: number, now: Date): Promise<number | null> {
  const [row] = await getDb()
    .update(mailboxes)
    .set({ reconnectToldAt: now })
    .where(
      and(
        eq(mailboxes.id, mailboxId),
        eq(mailboxes.status, 'needs_reconnect'),
        isNull(mailboxes.reconnectToldAt),
      ),
    )
    .returning({ userId: mailboxes.userId });
  return row?.userId ?? null;
}

/** The email did not go: the next try may send it. */
export async function releaseEndedNotice(mailboxId: number, at: Date): Promise<void> {
  await getDb()
    .update(mailboxes)
    .set({ reconnectToldAt: null })
    .where(and(eq(mailboxes.id, mailboxId), eq(mailboxes.reconnectToldAt, at)));
}
