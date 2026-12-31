import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import { recordAudit } from '@/lib/audit';
import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db';
import { loginCodes, sessions, users, type User } from '@/lib/db/schema';
import { errors } from '@/lib/errors';
import { indiaDate, writeDay } from '@/lib/india-time';
import { getLogger } from '@/lib/logger';
import { NoticeInDoubt, type Notice } from '@/ports/notify';
import { getPorts } from '@/ports/registry';
import {
  CODE_TTL_MS,
  codeMatches,
  deviceToken,
  formatCode,
  generateCode,
  hashCode,
  hashIp,
  hashRequestToken,
  isCodeUsable,
} from './codes';
import { isInvited } from './invited';
import {
  CODE_NOT_SENT,
  INVALID_CODE,
  RATE_WINDOW_MS,
  TOO_MANY_CODES,
  codeSchema,
  emailSchema,
  lockFor,
  overLimit,
  triesFor,
  type Tx,
} from './service';
import { createSession } from './sessions';
import { findStaffByEmail } from './staff';
import { openWayBack } from './way-back';

/**
 * Move a candidate's account to another sign-in address.
 *
 * - The code goes to the new address: typing it proves that the person reads that mailbox. It is
 *   bound to the account, to the browser session that asked and to this one purpose.
 * - An address somebody already uses looks the same to the person asking as a free one. Its owner
 *   gets an email that says so, without a code. Sign-in says nothing more either.
 * - The allowances of an address are the ones of sign-in, counted together. On top, one account may
 *   ask only so often, so nobody can send codes to a list of strangers.
 * - A change ends every session and tells the old address, with a link that takes it back.
 */

const PURPOSE = 'change_email';
/** Codes one account may ask for per RATE_WINDOW_MS, whatever the address. */
export const MAX_CHANGES_ASKED = 5;

const subject = (userId: number, email: string) => `${PURPOSE}:${userId}:${email}`;

function readEmail(user: Pick<User, 'kind' | 'email'>, input: string): string {
  // A hiring account is tied to the work email its company was checked with.
  if (user.kind !== 'candidate') throw errors.forbidden();
  const parsed = emailSchema.safeParse(input);
  if (!parsed.success) throw errors.validation('Enter a valid email address.');
  if (parsed.data === user.email) throw errors.validation('You already sign in with that address.');
  return parsed.data;
}

async function isTaken(tx: Tx, email: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  return row !== undefined || (await findStaffByEmail(tx, email)) !== null;
}

type Account = Pick<User, 'id' | 'email' | 'kind'>;

export async function requestEmailChange(
  user: Account,
  input: { newEmail: string; sessionToken: string | undefined; ip: string | null },
  { now = new Date() }: { now?: Date } = {},
): Promise<{ isInDoubt: boolean }> {
  const email = readEmail(user, input.newEmail);
  if (!input.sessionToken) throw errors.unauthenticated();
  const { authSecret, appName } = getConfig();
  const requestTokenHash = hashRequestToken(input.sessionToken);
  const ipHash = input.ip ? hashIp(authSecret, input.ip) : null;
  const windowStart = new Date(now.getTime() - RATE_WINDOW_MS);
  const code = generateCode();

  const result = await getDb().transaction(async (tx) => {
    await lockFor(tx, `change-email:${user.id}`);
    // The locks of sign-in, in its order.
    await lockFor(tx, `signin:email:${email}`);
    if (ipHash) await lockFor(tx, `signin:address:${ipHash}`);
    const own = and(eq(loginCodes.userId, user.id), eq(loginCodes.purpose, PURPOSE));
    const [asked] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(loginCodes)
      .where(and(own, gt(loginCodes.createdAt, windowStart)));
    if ((asked?.n ?? 0) >= MAX_CHANGES_ASKED) return { refusedBy: 'account' };
    const refusedBy = await overLimit(tx, { email, ipHash, windowStart, isKnownDevice: false });
    if (refusedBy) return { refusedBy };

    await tx
      .update(loginCodes)
      .set({ consumedAt: now, updatedAt: now })
      .where(and(own, isNull(loginCodes.consumedAt)));
    // Written for an address in use too: it counts, and nobody can tell the difference.
    await tx.insert(loginCodes).values({
      email,
      codeHash: hashCode(authSecret, subject(user.id, email), code),
      accountKind: user.kind,
      purpose: PURPOSE,
      userId: user.id,
      ipHash,
      requestTokenHash,
      expiresAt: new Date(now.getTime() + CODE_TTL_MS),
      createdAt: now,
      updatedAt: now,
    });
    return { isTaken: await isTaken(tx, email) };
  });

  if (result.refusedBy !== undefined) {
    await recordAudit({
      actorUserId: user.id,
      action: 'account.email_change_limited',
      detail: { by: result.refusedBy },
    });
    throw errors.rateLimited(TOO_MANY_CODES);
  }

  const notice: Notice = result.isTaken
    ? {
        channel: 'email',
        to: email,
        subject: `This address already signs in to ${appName}`,
        body: `Someone asked to use this address for another ${appName} account. It already signs in to ${appName}, so nothing was changed.\n\nIf it was you, sign in with this address. If it was not, you can ignore this message.`,
      }
    : {
        channel: 'email',
        to: email,
        subject: `Your code to sign in to ${appName} with this address`,
        body: `Your code to use this address for your ${appName} account is ${formatCode(code)}. It expires in 10 minutes and works only in the browser that asked for it.\n\nDo not share it. If you did not ask for it, ignore this message.`,
      };
  try {
    await getPorts().notify.send(notice);
  } catch (error) {
    getLogger().error('account.email_code_not_sent', { err: error });
    if (!(error instanceof NoticeInDoubt)) throw errors.conflict(CODE_NOT_SENT);
    return { isInDoubt: true };
  }
  return { isInDoubt: false };
}

export interface EmailChanged {
  email: string;
  /** Every other session is over. This browser goes on with this one. */
  sessionToken: string;
  deviceToken: string;
}

export async function changeEmail(
  user: Account,
  input: { newEmail: string; code: string; sessionToken: string | undefined },
  { now = new Date() }: { now?: Date } = {},
): Promise<EmailChanged> {
  const email = readEmail(user, input.newEmail);
  const code = codeSchema.safeParse(input.code);
  if (!code.success || !input.sessionToken || !isInvited(email))
    throw errors.validation(INVALID_CODE);
  const { authSecret, appName, appUrl } = getConfig();
  const requestTokenHash = hashRequestToken(input.sessionToken);

  const done = await getDb().transaction(async (tx) => {
    await lockFor(tx, `change-email:${user.id}`);
    // Both addresses: nobody signs in with either while the account moves.
    for (const each of [user.email, email].sort()) await lockFor(tx, `signin:email:${each}`);

    const [row] = await tx
      .select()
      .from(loginCodes)
      .where(
        and(
          eq(loginCodes.userId, user.id),
          eq(loginCodes.purpose, PURPOSE),
          eq(loginCodes.email, email),
          eq(loginCodes.requestTokenHash, requestTokenHash),
          isNull(loginCodes.consumedAt),
        ),
      )
      .orderBy(desc(loginCodes.id))
      .limit(1)
      .for('update');
    const { allowed } = await triesFor(tx, email, now);
    if (!row || !isCodeUsable(row, now, allowed)) return null;
    if (!codeMatches(authSecret, subject(user.id, email), code.data, row.codeHash)) {
      await tx
        .update(loginCodes)
        .set({ attemptCount: row.attemptCount + 1, updatedAt: now })
        .where(eq(loginCodes.id, row.id));
      await recordAudit(
        {
          actorUserId: user.id,
          action: 'account.email_code_wrong',
          subjectType: 'login_code',
          subjectId: row.id,
        },
        tx,
      );
      return null;
    }
    await tx
      .update(loginCodes)
      .set({ consumedAt: now, updatedAt: now })
      .where(eq(loginCodes.id, row.id));
    // They read that mailbox, so they may know. Only when it was taken after the code went out.
    if (await isTaken(tx, email)) return 'taken' as const;

    // Only from the address they had when they asked: two changes at once cannot cross.
    const [moved] = await tx
      .update(users)
      .set({ email, updatedAt: now })
      .where(and(eq(users.id, user.id), eq(users.email, user.email), isNull(users.deletedAt)))
      .returning({ id: users.id });
    if (!moved) return null;
    await tx
      .update(sessions)
      .set({ revokedAt: now, updatedAt: now })
      .where(and(eq(sessions.userId, user.id), isNull(sessions.revokedAt)));
    await recordAudit(
      {
        actorUserId: user.id,
        action: 'account.email_changed',
        subjectType: 'user',
        subjectId: user.id,
      },
      tx,
    );
    const back = await openWayBack(tx, user, now);
    return { session: await createSession(user.id, { now }, tx), back };
  });
  if (done === 'taken')
    throw errors.conflict('That address already signs in to Rolish. Use another one.');
  if (!done) throw errors.validation(INVALID_CODE);
  const { session, back } = done;

  await getPorts()
    .notify.send({
      channel: 'email',
      to: user.email,
      subject: `Your ${appName} sign-in email was changed`,
      body: `Your ${appName} account now signs in with another address. This one no longer opens it, and every other browser was signed out.\n\nIf you did this, there is nothing to do.\n\nThis was not me: ${appUrl}/not-me/${back.token}\n\nThat link puts this address back and signs everybody out. It works once, until ${writeDay(indiaDate(back.until))}.`,
    })
    .catch((error: unknown) => getLogger().error('account.email_notice_failed', { err: error }));
  return { email, sessionToken: session.token, deviceToken: deviceToken(authSecret, email) };
}
