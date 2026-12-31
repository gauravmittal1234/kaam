import { recordAudit } from '@/lib/audit';
import {
  CODE_TTL_MS,
  GUARDED_CODE_ATTEMPTS,
  MAX_CODE_ATTEMPTS,
  codeMatches,
  generateCode,
  hashCode,
  hashIp,
  isCodeUsable,
} from '@/lib/auth/codes';
import {
  FAILURE_WINDOW_MS,
  MAX_CODES_PER_EMAIL,
  MAX_CODES_PER_IP,
  MAX_FAILURES_PER_EMAIL,
  RATE_WINDOW_MS,
  codeSchema,
  emailSchema,
} from '@/lib/auth/service';
import { getConfig } from '@/lib/config';
import type { DbOrTx } from '@/lib/db';
import { errors } from '@/lib/errors';
import {
  domainAndParents,
  domainOfEmail,
  isPersonalOrDisposable,
  mailboxOf,
  registrableDomain,
} from './domains';
import {
  blankCandidateCodes,
  consumeLiveCodes,
  countCodesSince,
  findCompanyByDomains,
  inTransaction,
  insertCode,
  loadPendingCode,
  loadWorkEmailsOf,
  lockKey,
  lockLiveCode,
  sumFailuresSince,
  updateCode,
  type CompanyIdentity,
  type WorkEmailCodeRow,
} from './queries';

/**
 * The work-email code itself, apart from what passing it means: which addresses count, how
 * a code is made, limited and checked. The hiring side uses it to let someone act for a
 * company; insider sessions use it to show that someone works there.
 *
 * The code is the sign-in code's twin and has the same protections, built from the same
 * parts (`@/lib/auth/codes` and the limits in `@/lib/auth/service`): eight digits, only a
 * keyed hash stored, ten minutes to use it, five tries (one, once ten wrong guesses have
 * been made in a day), five codes per fifteen minutes per person and per address, and all
 * counting done one caller at a time. A code can only be confirmed by the signed-in user
 * who asked for it.
 */

export const INVALID_CODE =
  'That code is not right or has expired. Check it, or ask for a new one.';
export const NOT_WORK =
  'Use your work email. Personal addresses (Gmail, Outlook, Yahoo and similar) and temporary addresses cannot be used.';
const TOO_MANY = 'Too many codes requested. Wait 15 minutes and try again.';

const codeKey = (userId: number, email: string) => `work:${userId}:${email}`;

export interface WorkAddress {
  email: string;
  domain: string;
  /** The smallest part of the domain that belongs to one organisation. */
  base: string;
}

/** A usable work address, or a plain refusal: malformed, personal and throwaway ones are out. */
export function parseWorkEmail(value: unknown): WorkAddress {
  const parsed = emailSchema.safeParse(value);
  if (!parsed.success) throw errors.validation('Enter a valid email address.');
  const domain = domainOfEmail(parsed.data);
  const base = domain ? registrableDomain(domain) : null;
  if (!domain || !base || isPersonalOrDisposable(domain)) throw errors.validation(NOT_WORK);
  return { email: parsed.data, domain, base };
}

/** The company on Rolish that a mail address's domain belongs to, if there is one. */
export async function findCompanyForEmail(
  email: string,
  tx?: DbOrTx,
): Promise<CompanyIdentity | null> {
  const domain = domainOfEmail(email);
  return domain ? findCompanyByDomains(domainAndParents(domain), tx) : null;
}

/**
 * Make a code for a work address and store its hash. The caller writes and sends the
 * message. `isTaken` says the address already proved something for someone else: then the
 * code is dead on arrival, and the caller must never tell the person asking, so this cannot
 * be used to look addresses up.
 */
export async function issueWorkEmailCode(
  request: {
    userId: number;
    email: string;
    companyId: number | null;
    newCompanyName?: string | null;
    isTaken: (tx: DbOrTx) => Promise<boolean>;
    /** The audit action when a limit is reached. */
    limitAction: string;
  },
  options: { ip: string | null; now: Date },
): Promise<{ code: string; isTaken: boolean }> {
  const { userId, email } = request;
  const { now } = options;
  const { authSecret } = getConfig();
  const ipHash = options.ip ? hashIp(authSecret, options.ip) : null;
  const since = new Date(now.getTime() - RATE_WINDOW_MS);
  const code = generateCode();
  const refused = await inTransaction(async (tx) => {
    // Always person, then address, then network address, so requests never wait on each other.
    await lockKey(tx, `work-email:user:${userId}`);
    await lockKey(tx, `work-email:address:${mailboxOf(email)}`);
    if (ipHash) await lockKey(tx, `work-email:ip:${ipHash}`);
    if ((await countCodesSince(tx, { userId }, since)) >= MAX_CODES_PER_EMAIL) return 'user';
    if ((await countCodesSince(tx, { email }, since)) >= MAX_CODES_PER_EMAIL) return 'address';
    if (ipHash && (await countCodesSince(tx, { ipHash }, since)) >= MAX_CODES_PER_IP) return 'ip';
    // One live code per person.
    await consumeLiveCodes(tx, userId, now);
    // An address someone else proved gets no usable code, and the try counts.
    const isTaken = await request.isTaken(tx);
    await insertCode(tx, {
      userId,
      email,
      companyId: request.companyId,
      newCompanyName: request.newCompanyName ?? null,
      codeHash: hashCode(authSecret, codeKey(userId, email), code),
      ipHash,
      expiresAt: new Date(now.getTime() + CODE_TTL_MS),
      now,
      ...(isTaken ? { consumedAt: now } : {}),
    });
    return isTaken ? 'taken' : null;
  });
  if (refused && refused !== 'taken') {
    await recordAudit({
      actorUserId: userId,
      action: request.limitAction,
      detail: { by: refused },
    });
    throw errors.rateLimited(TOO_MANY);
  }
  return { code, isTaken: refused === 'taken' };
}

/** What a person typed as a code, cleaned. Refuses anything that cannot be one. */
export function parseWorkEmailCode(value: unknown): string {
  const parsed = codeSchema.safeParse(value);
  if (!parsed.success) throw errors.validation(INVALID_CODE);
  return parsed.data;
}

/**
 * Check a typed code inside the caller's transaction, which must hold the
 * `work-email:user:<id>` lock. Null means it was wrong or cannot be used: the caller must
 * then let the transaction commit, so the failed try is counted, and only afterwards refuse.
 */
export async function redeemWorkEmailCode(
  tx: DbOrTx,
  request: { userId: number; code: string; lockedAction: string },
  now: Date,
): Promise<WorkEmailCodeRow | null> {
  const { userId, code } = request;
  const { authSecret } = getConfig();
  const row = await lockLiveCode(tx, userId);
  const failures = await sumFailuresSince(tx, userId, new Date(now.getTime() - FAILURE_WINDOW_MS));
  const allowed = failures >= MAX_FAILURES_PER_EMAIL ? GUARDED_CODE_ATTEMPTS : MAX_CODE_ATTEMPTS;
  if (!row || !isCodeUsable(row, now, allowed)) {
    // The same work as a real check, so timing says nothing.
    codeMatches(authSecret, 'none', code, hashCode(authSecret, 'none', '------'));
    return null;
  }
  if (!codeMatches(authSecret, codeKey(userId, row.email), code, row.codeHash)) {
    const attemptCount = row.attemptCount + 1;
    await updateCode(tx, row.id, { attemptCount }, now);
    if (attemptCount >= allowed) {
      await recordAudit(
        { actorUserId: userId, action: request.lockedAction, subjectId: row.id },
        tx,
      );
    }
    return null;
  }
  await updateCode(tx, row.id, { consumedAt: now }, now);
  return row;
}

/** Run work holding the lock every work-email change of one person takes. */
export function withWorkEmailLock<T>(userId: number, work: (tx: DbOrTx) => Promise<T>): Promise<T> {
  return inTransaction(async (tx) => {
    await lockKey(tx, `work-email:user:${userId}`);
    return work(tx);
  });
}

/** The code a person was sent and can type in, whether or not it can work. */
export const pendingWorkEmailCode = loadPendingCode;

/**
 * Blank the addresses candidates typed for a work-email check, once the limits no longer
 * need them. A candidate's work address is not kept: it would tie them to their employer.
 */
export async function forgetCandidateWorkEmails(before: Date): Promise<void> {
  await blankCandidateCodes(before);
}

/** Work addresses in use by verified hiring users of these companies. */
export async function listHiringWorkEmails(companyIds: number[]): Promise<string[]> {
  return companyIds.length === 0 ? [] : loadWorkEmailsOf(companyIds);
}
