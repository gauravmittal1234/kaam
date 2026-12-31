import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { recordAudit } from '@/lib/audit';
import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db';
import { ACCOUNT_KINDS, loginCodes, users, type AccountKind, type User } from '@/lib/db/schema';
import { errors } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import { NoticeInDoubt } from '@/ports/notify';
import { getPorts } from '@/ports/registry';
import {
  CODE_LENGTH,
  CODE_TTL_MS,
  GUARDED_CODE_ATTEMPTS,
  MAX_CODE_ATTEMPTS,
  codeMatches,
  deviceToken,
  formatCode,
  generateCode,
  generateRequestToken,
  hashCode,
  hashIp,
  hashRequestToken,
  isCodeUsable,
  isKnownDevice,
  normalizeEmail,
} from './codes';
import { isInvited } from './invited';
import { createSession, revokeSession } from './sessions';
import { createStaffSession, findStaffByEmail, type StaffMember } from './staff';

/**
 * Sign-in by emailed one-time code.
 *
 * The limits are designed together (docs/DECISIONS.md, decision 14):
 * - A code is eight digits and can only be tried from the browser that asked for it.
 *   So a stranger who knows an email can neither guess at the owner's code nor use up
 *   its tries, and asking for another code does not cancel the owner's.
 * - Wrong guesses are counted per email across codes. Past MAX_FAILURES_PER_EMAIL in
 *   FAILURE_WINDOW_MS, every code for that email allows one try instead of five until
 *   the window has passed. Guessing is slowed to a crawl; the owner, who types the code
 *   they were sent, still gets in.
 * - Code requests are capped per email, with a smaller cap per network address inside
 *   it so one address cannot use up the email's whole allowance, and a separate
 *   allowance for a browser that has signed in as that email before.
 * - Counting and inserting happen in one transaction under a per-email (and
 *   per-address) advisory lock, so parallel requests cannot slip past a cap.
 */

export const RATE_WINDOW_MS = 15 * 60 * 1000;
/** Codes per email per window, from browsers not known for that email. */
export const MAX_CODES_PER_EMAIL = 5;
/** Of those, how many one network address may ask for. */
export const MAX_CODES_PER_EMAIL_PER_ADDRESS = 3;
/** Codes per email per window from browsers that have signed in as it before. */
export const MAX_CODES_PER_KNOWN_DEVICE = 5;
/** Codes per network address per window, across all emails. */
export const MAX_CODES_PER_IP = 20;
export const FAILURE_WINDOW_MS = 24 * 60 * 60 * 1000;
/** Wrong guesses per email per FAILURE_WINDOW_MS before its codes drop to one try each. */
export const MAX_FAILURES_PER_EMAIL = 10;

export const INVALID_CODE =
  'That code is not right or has expired. Check it, or ask for a new one.';
export const CODE_NOT_SENT =
  'We could not send the code just now. The fault is ours, not your email address. Wait a few minutes and try again.';
export const TOO_MANY_CODES = 'Too many codes requested. Wait 15 minutes and try again.';

export const emailSchema = z
  .string()
  .transform(normalizeEmail)
  .pipe(z.email('Enter a valid email address.').max(320, 'Enter a valid email address.'));
export const accountKindSchema = z.enum(ACCOUNT_KINDS);
export const codeSchema = z
  .string()
  .transform((value) => value.replace(/\s+/g, ''))
  .pipe(
    z.string().regex(new RegExp(`^\\d{${CODE_LENGTH}}$`), `Enter the ${CODE_LENGTH}-digit code.`),
  );

export type Tx = Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0];

/** One caller at a time per key, until the transaction ends. */
export async function lockFor(tx: Tx, key: string): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
}

/** Which allowance of codes is used up, if any. The caller holds the locks. */
export async function overLimit(
  tx: Tx,
  asked: { email: string; ipHash: string | null; windowStart: Date; isKnownDevice: boolean },
): Promise<string | null> {
  const { email, ipHash, windowStart } = asked;
  const forEmail = await tx
    .select({ ipHash: loginCodes.ipHash, isKnownDevice: loginCodes.isKnownDevice })
    .from(loginCodes)
    .where(and(eq(loginCodes.email, email), gt(loginCodes.createdAt, windowStart)));
  if (asked.isKnownDevice) {
    const fromKnown = forEmail.filter((row) => row.isKnownDevice).length;
    return fromKnown >= MAX_CODES_PER_KNOWN_DEVICE ? 'known_device' : null;
  }
  const fromOthers = forEmail.filter((row) => !row.isKnownDevice);
  if (fromOthers.length >= MAX_CODES_PER_EMAIL) return 'email';
  if (!ipHash) return null;
  const sameAddress = fromOthers.filter((row) => row.ipHash === ipHash).length;
  if (sameAddress >= MAX_CODES_PER_EMAIL_PER_ADDRESS) return 'address_for_email';
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(loginCodes)
    .where(
      and(
        eq(loginCodes.ipHash, ipHash),
        eq(loginCodes.isKnownDevice, false),
        gt(loginCodes.createdAt, windowStart),
      ),
    );
  return (row?.n ?? 0) >= MAX_CODES_PER_IP ? 'address' : null;
}

/** Wrong guesses at an address lately, and how many a code for it allows now. */
export async function triesFor(
  tx: Tx,
  email: string,
  now: Date,
): Promise<{ failures: number; allowed: number }> {
  const [failed] = await tx
    .select({ n: sql<number>`coalesce(sum(${loginCodes.attemptCount}), 0)::int` })
    .from(loginCodes)
    .where(
      and(
        eq(loginCodes.email, email),
        gt(loginCodes.createdAt, new Date(now.getTime() - FAILURE_WINDOW_MS)),
      ),
    );
  const failures = failed?.n ?? 0;
  return {
    failures,
    allowed: failures >= MAX_FAILURES_PER_EMAIL ? GUARDED_CODE_ATTEMPTS : MAX_CODE_ATTEMPTS,
  };
}

export interface RequestCodeInput {
  email: string;
  accountKind: AccountKind;
  /** The caller's address (or address block), or null when it is not known. Stored only as a keyed hash. */
  ip: string | null;
  /** The token this browser got with its previous request, if any: that code is cancelled. */
  requestToken?: string;
  /** The known-device token this browser holds, if any. */
  deviceToken?: string;
}

export interface CodeRequested {
  /** For the requesting browser's cookie. The code can only be tried with it. */
  requestToken: string;
  /** The email service did not answer: the code may or may not arrive. */
  isInDoubt: boolean;
}

/**
 * Create a code and send it. Behaves the same whether or not the email has an
 * account, so it cannot be used to find out who is registered.
 */
export async function requestSignInCode(
  input: RequestCodeInput,
  options: { now?: Date } = {},
): Promise<CodeRequested> {
  const now = options.now ?? new Date();
  const parsedEmail = emailSchema.safeParse(input.email);
  if (!parsedEmail.success) throw errors.validation('Enter a valid email address.');
  const email = parsedEmail.data;
  const accountKind = accountKindSchema.parse(input.accountKind);
  const config = getConfig();
  const ipHash = input.ip ? hashIp(config.authSecret, input.ip) : null;
  const knownDevice = isKnownDevice(config.authSecret, email, input.deviceToken);
  const windowStart = new Date(now.getTime() - RATE_WINDOW_MS);
  const code = generateCode();
  const requestToken = generateRequestToken();

  const refusedBy = await getDb().transaction(async (tx) => {
    // Always email first, then address, so two requests can never wait on each other.
    await lockFor(tx, `signin:email:${email}`);
    if (ipHash) await lockFor(tx, `signin:address:${ipHash}`);

    const refused = await overLimit(tx, { email, ipHash, windowStart, isKnownDevice: knownDevice });
    if (refused) return refused;

    // A browser has one live code at a time. Codes asked for elsewhere are left alone.
    if (input.requestToken) {
      await tx
        .update(loginCodes)
        .set({ consumedAt: now, updatedAt: now })
        .where(
          and(
            eq(loginCodes.email, email),
            eq(loginCodes.requestTokenHash, hashRequestToken(input.requestToken)),
            isNull(loginCodes.consumedAt),
          ),
        );
    }
    await tx.insert(loginCodes).values({
      email,
      codeHash: hashCode(config.authSecret, email, code),
      accountKind,
      ipHash,
      requestTokenHash: hashRequestToken(requestToken),
      isKnownDevice: knownDevice,
      expiresAt: new Date(now.getTime() + CODE_TTL_MS),
      createdAt: now,
      updatedAt: now,
    });
    return null;
  });

  if (refusedBy) {
    await recordAudit({ action: 'sign_in.rate_limited', detail: { by: refusedBy } });
    throw errors.rateLimited(TOO_MANY_CODES);
  }

  try {
    await getPorts().notify.send({
      channel: 'email',
      to: email,
      subject: `Your ${config.appName} sign-in code`,
      body: `Your ${config.appName} sign-in code is ${formatCode(code)}. It expires in 10 minutes and works only in the browser that asked for it. If you did not ask for it, ignore this message.`,
    });
  } catch (error) {
    getLogger().error('sign_in.code_not_sent', { err: error });
    if (!(error instanceof NoticeInDoubt)) throw errors.conflict(CODE_NOT_SENT);
    // It may still arrive, and works then: they need the page that asks for it.
    return { requestToken, isInDoubt: true };
  }
  return { requestToken, isInDoubt: false };
}

export interface VerifyCodeInput {
  email: string;
  code: string;
  /** The token this browser was given when it asked for the code. */
  requestToken: string | undefined;
  /** The session cookie the browser already holds, if any; it is replaced. */
  currentSessionToken?: string;
}

export interface SignedIn {
  kind: 'account';
  user: User;
  /** The account was made just now, by this sign-in. */
  isNew: boolean;
  sessionToken: string;
  expiresAt: Date;
  /** For this browser's known-device cookie. See `deviceToken` in ./codes. */
  deviceToken: string;
}

/** The address belongs to Rolish's staff: a staff session, and no ordinary account. */
export interface StaffSignedIn extends Omit<SignedIn, 'kind' | 'user' | 'isNew'> {
  kind: 'staff';
  staff: StaffMember;
}

/**
 * Check a code. On success: mark it used, create the account if the email is new,
 * start a session. Every failure gives the same message. A staff address starts a staff
 * session instead, whichever kind of account the form asked for.
 */
export async function verifySignInCode(
  input: VerifyCodeInput,
  options: { now?: Date } = {},
): Promise<SignedIn | StaffSignedIn> {
  const now = options.now ?? new Date();
  const parsedEmail = emailSchema.safeParse(input.email);
  const parsedCode = codeSchema.safeParse(input.code);
  if (!parsedEmail.success || !parsedCode.success) throw errors.validation(INVALID_CODE);
  const email = parsedEmail.data;
  // Nobody else was sent a code (see InvitedOnlyNotify), so this only stops a lucky guess
  // and a code from before the address left the list.
  if (!isInvited(email)) throw errors.validation(INVALID_CODE);
  const code = parsedCode.data;
  const { authSecret } = getConfig();

  const tokenHash = input.requestToken ? hashRequestToken(input.requestToken) : null;

  const result = await getDb().transaction(async (tx): Promise<SignedIn | StaffMember | null> => {
    await lockFor(tx, `signin:email:${email}`);
    // Only the code this browser asked for. No token, no code to try.
    const [row] = tokenHash
      ? await tx
          .select()
          .from(loginCodes)
          .where(
            and(
              eq(loginCodes.email, email),
              eq(loginCodes.requestTokenHash, tokenHash),
              eq(loginCodes.purpose, 'sign_in'),
              isNull(loginCodes.consumedAt),
            ),
          )
          .orderBy(desc(loginCodes.createdAt), desc(loginCodes.id))
          .limit(1)
          .for('update')
      : [];
    const { failures, allowed } = await triesFor(tx, email, now);
    if (!row || !isCodeUsable(row, now, allowed)) {
      // Do the same work as a real check, so timing says nothing.
      codeMatches(authSecret, email, code, hashCode(authSecret, email, '------'));
      return null;
    }

    if (!codeMatches(authSecret, email, code, row.codeHash)) {
      const attemptCount = row.attemptCount + 1;
      await tx
        .update(loginCodes)
        .set({ attemptCount, updatedAt: now })
        .where(eq(loginCodes.id, row.id));
      if (attemptCount >= allowed) {
        await recordAudit(
          { action: 'sign_in.code_locked', subjectType: 'login_code', subjectId: row.id },
          tx,
        );
      }
      if (failures + 1 === MAX_FAILURES_PER_EMAIL) {
        await recordAudit(
          { action: 'sign_in.email_guarded', subjectType: 'login_code', subjectId: row.id },
          tx,
        );
      }
      return null;
    }
    await tx
      .update(loginCodes)
      .set({ consumedAt: now, updatedAt: now })
      .where(eq(loginCodes.id, row.id));

    // `addStaff` takes the same lock, so an address cannot become both.
    const staff = await findStaffByEmail(tx, email);
    if (staff) return staff;

    let [user] = await tx.select().from(users).where(eq(users.email, email)).limit(1);
    if (user?.deletedAt) return null;
    const isNew = !user;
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
    return {
      kind: 'account',
      user,
      isNew,
      sessionToken: session.token,
      expiresAt: session.expiresAt,
      deviceToken: deviceToken(authSecret, email),
    };
  });

  if (!result) throw errors.validation(INVALID_CODE);
  if ('kind' in result) return result;
  const session = await createStaffSession(result.id, { now });
  await recordAudit({
    action: 'staff.signed_in',
    subjectType: 'staff_member',
    subjectId: result.id,
  });
  return {
    kind: 'staff',
    staff: result,
    sessionToken: session.token,
    expiresAt: session.expiresAt,
    deviceToken: deviceToken(authSecret, email),
  };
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
