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
import { wayBackUntil } from '@/lib/auth/way-back';
import { getConfig } from '@/lib/config';
import { getDb, type DbOrTx } from '@/lib/db';
import { loginCodes, type User } from '@/lib/db/schema';
import { errors } from '@/lib/errors';
import { indiaDate, writeDay } from '@/lib/india-time';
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

/**
 * After a change of the sign-in email the code goes to the new address, which whoever holds an open
 * session can choose. So nothing is deleted while the address before can take the account back.
 */
export async function assertNoWayBack(tx: DbOrTx, userId: number, now: Date): Promise<void> {
  const until = await wayBackUntil(tx, userId, now);
  if (until) {
    throw errors.conflict(
      `Your sign-in email changed this week. To keep you safe, the account can be deleted after ${writeDay(indiaDate(until))}.`,
    );
  }
}

export async function requestDeletionCode(
  user: Pick<User, 'id' | 'email' | 'kind'>,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  const { authSecret, appName } = getConfig();
  const code = generateCode();
  const own = and(eq(loginCodes.email, user.email), eq(loginCodes.purpose, PURPOSE));
  await assertNoWayBack(getDb(), user.id, now);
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
