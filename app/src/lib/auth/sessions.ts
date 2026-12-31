import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { getDb, type DbOrTx } from '@/lib/db';
import { sessions, users, type User } from '@/lib/db/schema';
import { isInvited } from './invited';

/**
 * Server sessions. The browser holds a random token in an httpOnly cookie; the
 * database holds only its SHA-256 (the token has 256 bits of entropy, so a plain
 * hash is enough). Sessions are revoked, never deleted.
 */

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export interface CreateSessionOptions {
  now?: Date;
  /** The token the browser held before; that session is revoked if it is this user's. */
  replaces?: string;
}

export interface NewSession {
  id: number;
  token: string;
  expiresAt: Date;
}

export async function createSession(
  userId: number,
  options: CreateSessionOptions = {},
  tx: DbOrTx = getDb(),
): Promise<NewSession> {
  const now = options.now ?? new Date();
  if (options.replaces) {
    await tx
      .update(sessions)
      .set({ revokedAt: now, updatedAt: now })
      .where(
        and(
          eq(sessions.tokenHash, hashSessionToken(options.replaces)),
          eq(sessions.userId, userId),
          isNull(sessions.revokedAt),
        ),
      );
  }
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  const [row] = await tx
    .insert(sessions)
    .values({
      userId,
      tokenHash: hashSessionToken(token),
      expiresAt,
      createdAt: now,
      updatedAt: now,
    })
    .returning({ id: sessions.id });
  return { id: (row as { id: number }).id, token, expiresAt };
}

/** The signed-in user for a cookie token, or null if the session is not live. */
export async function getSessionUser(
  token: string | undefined | null,
  options: { now?: Date } = {},
): Promise<User | null> {
  if (!token) return null;
  const now = options.now ?? new Date();
  const [row] = await getDb()
    .select({ user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(
      and(
        eq(sessions.tokenHash, hashSessionToken(token)),
        isNull(sessions.revokedAt),
        gt(sessions.expiresAt, now),
        isNull(users.deletedAt),
      ),
    )
    .limit(1);
  return row && isInvited(row.user.email) ? row.user : null;
}

export async function revokeSession(token: string, options: { now?: Date } = {}): Promise<void> {
  const now = options.now ?? new Date();
  await getDb()
    .update(sessions)
    .set({ revokedAt: now, updatedAt: now })
    .where(and(eq(sessions.tokenHash, hashSessionToken(token)), isNull(sessions.revokedAt)));
}

/** Signs somebody out everywhere, in the change that ends what they could do. */
export async function revokeSessionsOf(tx: DbOrTx, userId: number, now: Date): Promise<void> {
  await tx
    .update(sessions)
    .set({ revokedAt: now, updatedAt: now })
    .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
}
