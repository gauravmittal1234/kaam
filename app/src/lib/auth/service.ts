import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { recordAudit } from '@/lib/audit';
import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db';
import { ACCOUNT_KINDS, loginCodes, users, type AccountKind, type User } from '@/lib/db/schema';
import { errors } from '@/lib/errors';
import { getPorts } from '@/ports/registry';
import {
  CODE_LENGTH,
  CODE_TTL_MS,
  MAX_CODE_ATTEMPTS,
  codeMatches,
  generateCode,
  hashCode,
  hashIp,
  isCodeUsable,
  normalizeEmail,
} from './codes';
import { createSession, revokeSession } from './sessions';

/** Sign-in by emailed one-time code. */

export const RATE_WINDOW_MS = 15 * 60 * 1000;
export const MAX_CODES_PER_EMAIL = 5;
export const MAX_CODES_PER_IP = 20;

const INVALID_CODE = 'That code is not right or has expired. Request a new one.';

export const emailSchema = z
  .string()
  .transform(normalizeEmail)
  .pipe(z.email('Enter a valid email address.').max(320, 'Enter a valid email address.'));
export const accountKindSchema = z.enum(ACCOUNT_KINDS);
export const codeSchema = z
  .string()
  .transform((value) => value.replace(/\s+/g, ''))
  .pipe(z.string().regex(new RegExp(`^\\d{${CODE_LENGTH}}$`), 'Enter the 6-digit code.'));

export interface RequestCodeInput {
  email: string;
  accountKind: AccountKind;
  /** The requesting address, or "unknown". Stored only as a keyed hash. */
  ip: string;
}

/**
 * Create a code and send it. Behaves the same whether or not the email has an
 * account, so it cannot be used to find out who is registered.
 */
export async function requestSignInCode(
  input: RequestCodeInput,
  options: { now?: Date } = {},
): Promise<void> {
  const now = options.now ?? new Date();
  const parsedEmail = emailSchema.safeParse(input.email);
  if (!parsedEmail.success) throw errors.validation('Enter a valid email address.');
  const email = parsedEmail.data;
  const accountKind = accountKindSchema.parse(input.accountKind);
  const config = getConfig();
  const ipHash = hashIp(config.authSecret, input.ip || 'unknown');
  const windowStart = new Date(now.getTime() - RATE_WINDOW_MS);
  const db = getDb();

  const count = async (
    column: typeof loginCodes.email | typeof loginCodes.ipHash,
    value: string,
  ) => {
    const [row] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(loginCodes)
      .where(and(eq(column, value), gt(loginCodes.createdAt, windowStart)));
    return row?.n ?? 0;
  };
  if ((await count(loginCodes.email, email)) >= MAX_CODES_PER_EMAIL) {
    await recordAudit({ action: 'sign_in.rate_limited', detail: { by: 'email' } });
    throw errors.rateLimited('Too many codes requested. Wait 15 minutes and try again.');
  }
  if ((await count(loginCodes.ipHash, ipHash)) >= MAX_CODES_PER_IP) {
    await recordAudit({ action: 'sign_in.rate_limited', detail: { by: 'address' } });
    throw errors.rateLimited('Too many codes requested. Wait 15 minutes and try again.');
  }

  const code = generateCode();
  await db.transaction(async (tx) => {
    // Only the newest code for an email is ever usable.
    await tx
      .update(loginCodes)
      .set({ consumedAt: now, updatedAt: now })
      .where(and(eq(loginCodes.email, email), isNull(loginCodes.consumedAt)));
    await tx.insert(loginCodes).values({
      email,
      codeHash: hashCode(config.authSecret, email, code),
      accountKind,
      ipHash,
      expiresAt: new Date(now.getTime() + CODE_TTL_MS),
      createdAt: now,
      updatedAt: now,
    });
  });

  await getPorts().notify.send({
    channel: 'email',
    to: email,
    subject: `Your ${config.appName} sign-in code`,
    body: `Your ${config.appName} sign-in code is ${code}. It expires in 10 minutes. If you did not ask for it, ignore this message.`,
  });
}

export interface VerifyCodeInput {
  email: string;
  code: string;
  /** The session cookie the browser already holds, if any; it is replaced. */
  currentSessionToken?: string;
}

export interface SignedIn {
  user: User;
  sessionToken: string;
  expiresAt: Date;
}

/**
 * Check a code. On success: mark it used, create the account if the email is new,
 * start a session. Every failure gives the same message.
 */
export async function verifySignInCode(
  input: VerifyCodeInput,
  options: { now?: Date } = {},
): Promise<SignedIn> {
  const now = options.now ?? new Date();
  const parsedEmail = emailSchema.safeParse(input.email);
  const parsedCode = codeSchema.safeParse(input.code);
  if (!parsedEmail.success || !parsedCode.success) throw errors.validation(INVALID_CODE);
  const email = parsedEmail.data;
  const code = parsedCode.data;
  const { authSecret } = getConfig();

  const result = await getDb().transaction(async (tx): Promise<SignedIn | null> => {
    const [row] = await tx
      .select()
      .from(loginCodes)
      .where(and(eq(loginCodes.email, email), isNull(loginCodes.consumedAt)))
      .orderBy(desc(loginCodes.createdAt), desc(loginCodes.id))
      .limit(1)
      .for('update');
    if (!row || !isCodeUsable(row, now)) {
      // Do the same work as a real check, so timing says nothing.
      codeMatches(authSecret, email, code, hashCode(authSecret, email, '------'));
      return null;
    }

    const attemptCount = row.attemptCount + 1;
    if (!codeMatches(authSecret, email, code, row.codeHash)) {
      await tx
        .update(loginCodes)
        .set({ attemptCount, updatedAt: now })
        .where(eq(loginCodes.id, row.id));
      if (attemptCount >= MAX_CODE_ATTEMPTS) {
        await recordAudit(
          { action: 'sign_in.code_locked', subjectType: 'login_code', subjectId: row.id },
          tx,
        );
      }
      return null;
    }
    await tx
      .update(loginCodes)
      .set({ attemptCount, consumedAt: now, updatedAt: now })
      .where(eq(loginCodes.id, row.id));

    let [user] = await tx.select().from(users).where(eq(users.email, email)).limit(1);
    if (user?.deletedAt) return null;
    if (!user) {
      [user] = await tx
        .insert(users)
        .values({ email, kind: row.accountKind, createdAt: now, updatedAt: now })
        .returning();
      await recordAudit(
        {
          actorUserId: user?.id,
          action: 'user.created',
          subjectType: 'user',
          subjectId: user?.id,
          detail: { kind: row.accountKind },
        },
        tx,
      );
    }
    if (!user) throw errors.internal('User row was not created.');

    const session = await createSession(user.id, { now, replaces: input.currentSessionToken }, tx);
    await recordAudit(
      {
        actorUserId: user.id,
        action: 'session.created',
        subjectType: 'session',
        subjectId: session.id,
        detail: { method: 'email_code' },
      },
      tx,
    );
    return { user, sessionToken: session.token, expiresAt: session.expiresAt };
  });

  if (!result) throw errors.validation(INVALID_CODE);
  return result;
}

/** End a session (sign out). */
export async function signOut(sessionToken: string | undefined, userId?: number): Promise<void> {
  if (!sessionToken) return;
  await revokeSession(sessionToken);
  await recordAudit({
    actorUserId: userId ?? null,
    action: 'session.revoked',
    detail: { reason: 'sign_out' },
  });
}
