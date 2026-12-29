import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import { recordAudit } from '@/lib/audit';
import {
  CODE_TTL_MS,
  MAX_CODE_ATTEMPTS,
  codeMatches,
  formatCode,
  generateCode,
  hashCode,
  isCodeUsable,
} from '@/lib/auth/codes';
import { RATE_WINDOW_MS, codeSchema } from '@/lib/auth/service';
import { getConfig } from '@/lib/config';
import { getDb, type DbOrTx } from '@/lib/db';
import { loginCodes, type User } from '@/lib/db/schema';
import { errors } from '@/lib/errors';
import { getPorts } from '@/ports/registry';

/**
 * The code that proves the person deleting the account can also read its mailbox. An open
 * browser alone is not enough. It works for nothing else, and a sign-in code does not work here.
 */

const PURPOSE = 'delete_account';
const MAX_CODES = 3;
const INVALID = 'That code is not right or has expired. Check it, or ask for a new one.';

/** The purpose is part of what is hashed, so one code can never stand in for another. */
const subject = (email: string) => `${PURPOSE}:${email}`;

const lock = (tx: DbOrTx, userId: number) =>
  tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`account:${userId}`}, 0))`);

export async function requestDeletionCode(
  user: Pick<User, 'id' | 'email' | 'kind'>,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  const { authSecret, appName } = getConfig();
  const code = generateCode();
  const own = and(eq(loginCodes.email, user.email), eq(loginCodes.purpose, PURPOSE));
  await getDb().transaction(async (tx) => {
    await lock(tx, user.id);
    const [row] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(loginCodes)
      .where(and(own, gt(loginCodes.createdAt, new Date(now.getTime() - RATE_WINDOW_MS))));
    if ((row?.n ?? 0) >= MAX_CODES) {
      throw errors.rateLimited('Too many codes requested. Wait 15 minutes and try again.');
    }
    await tx
      .update(loginCodes)
      .set({ consumedAt: now, updatedAt: now })
      .where(and(own, isNull(loginCodes.consumedAt)));
    await tx.insert(loginCodes).values({
      email: user.email,
      codeHash: hashCode(authSecret, subject(user.email), code),
      accountKind: user.kind,
      purpose: PURPOSE,
      expiresAt: new Date(now.getTime() + CODE_TTL_MS),
      createdAt: now,
      updatedAt: now,
    });
  });
  await getPorts().notify.send({
    channel: 'email',
    to: user.email,
    subject: `Your code to delete your ${appName} account`,
    body: `Your code to delete your ${appName} account is ${formatCode(code)}. It expires in 10 minutes. Deleting cannot be undone.\n\nIf you did not ask for this, someone may be using your account. Do not share the code. Sign in and sign out again on any browser you do not know.`,
  });
}

/** Use up the code. Throws when it is wrong, old, or has been tried too often. */
export async function spendDeletionCode(
  user: Pick<User, 'id' | 'email'>,
  input: unknown,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  const parsed = codeSchema.safeParse(input);
  if (!parsed.success) throw errors.validation(INVALID);
  const { authSecret } = getConfig();
  const isRight = await getDb().transaction(async (tx) => {
    await lock(tx, user.id);
    const [row] = await tx
      .select()
      .from(loginCodes)
      .where(
        and(
          eq(loginCodes.email, user.email),
          eq(loginCodes.purpose, PURPOSE),
          isNull(loginCodes.consumedAt),
        ),
      )
      .orderBy(desc(loginCodes.id))
      .limit(1)
      .for('update');
    if (!row || !isCodeUsable(row, now, MAX_CODE_ATTEMPTS)) return false;
    const matches = codeMatches(authSecret, subject(user.email), parsed.data, row.codeHash);
    await tx
      .update(loginCodes)
      .set(
        matches
          ? { consumedAt: now, updatedAt: now }
          : { attemptCount: row.attemptCount + 1, updatedAt: now },
      )
      .where(eq(loginCodes.id, row.id));
    if (!matches) {
      await recordAudit({ actorUserId: user.id, action: 'account.delete_code_wrong' }, tx);
    }
    return matches;
  });
  if (!isRight) throw errors.validation(INVALID);
}
