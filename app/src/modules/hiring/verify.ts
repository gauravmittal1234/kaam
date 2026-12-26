import { z } from 'zod';
import { recordAudit } from '@/lib/audit';
import {
  CODE_TTL_MS,
  GUARDED_CODE_ATTEMPTS,
  MAX_CODE_ATTEMPTS,
  codeMatches,
  formatCode,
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
import type { User } from '@/lib/db/schema';
import { errors } from '@/lib/errors';
import { enqueueUnique } from '@/lib/jobs/queue';
import { ROLES_CHANGED_JOB } from '@/modules/roles';
import { getPorts } from '@/ports/registry';
import type { HiringActor } from './access';
import {
  domainAndParents,
  domainBelongsTo,
  domainOfEmail,
  isPersonalOrDisposable,
  registrableDomain,
} from './domains';
import {
  consumeLiveCodes,
  countCodesSince,
  countVerifiedUsers,
  findCompanyByDomains,
  inTransaction,
  insertCode,
  insertCompany,
  isWorkEmailTaken,
  loadCompanyIdentity,
  loadHiringProfile,
  loadLiveCode,
  loadTeam,
  lockKey,
  lockLiveCode,
  lockUser,
  setCompanyReviewedAt,
  setUserCompany,
  setUserDisplayName,
  sumFailuresSince,
  updateCode,
  upsertHiringProfile,
} from './queries';
import { closeCompanyPostedRoles } from './role-queries';

/**
 * Proving a work email, and what follows from it: the company a hiring user acts for.
 *
 * The code is the sign-in code's twin and has the same protections, built from the same
 * parts (`@/lib/auth/codes` and the limits in `@/lib/auth/service`): eight digits, only a
 * keyed hash stored, ten minutes to use it, five tries (one, once ten wrong guesses have
 * been made in a day), five codes per fifteen minutes per person and per address, and all
 * counting done one caller at a time. A code can only be confirmed by the signed-in user
 * who asked for it.
 *
 * "Verified" means this check passed and nothing more.
 */

const INVALID_CODE = 'That code is not right or has expired. Request a new one.';
const TOO_MANY = 'Too many codes requested. Wait 15 minutes and try again.';
const NOT_WORK =
  'Use your work email. Personal addresses (Gmail, Outlook, Yahoo and similar) and temporary addresses cannot be used.';
const TAKEN = 'That address has already been used to verify another account.';
const ALREADY = 'You are already verified for a company. Leave it first to verify for another.';

const text = (max: number, message: string) =>
  z
    .string()
    .transform((value) => value.replace(/\s+/g, ' ').trim())
    .pipe(z.string().min(2, message).max(max, message));

export const hiringProfileSchema = z.object({
  fullName: text(120, 'Enter your name.'),
  jobTitle: text(120, 'Enter your job title.'),
});
const companyNameSchema = text(200, 'Enter the company’s name.');

export interface HiringAccount {
  displayName: string | null;
  jobTitle: string | null;
  /** The address whose check passed. Null until then. */
  workEmail: string | null;
  verifiedAt: Date | null;
  company: { id: number; name: string; domain: string | null; isReviewed: boolean } | null;
  /** A code that was sent and can still be used. */
  pending: { email: string; expiresAt: Date } | null;
}

/** What a hiring user sees about their own account. */
export async function getHiringAccount(
  user: Pick<User, 'id' | 'displayName' | 'companyId' | 'isWorkEmailVerified'>,
  options: { now?: Date } = {},
): Promise<HiringAccount> {
  const profile = await loadHiringProfile(user.id);
  const company =
    user.isWorkEmailVerified && user.companyId ? await loadCompanyIdentity(user.companyId) : null;
  const pending = company ? null : await loadLiveCode(user.id, options.now ?? new Date());
  return {
    displayName: user.displayName,
    jobTitle: profile?.jobTitle || null,
    workEmail: company ? (profile?.workEmail ?? null) : null,
    verifiedAt: company ? (profile?.workEmailVerifiedAt ?? null) : null,
    company: company
      ? {
          id: company.id,
          name: company.name,
          domain: company.domain,
          isReviewed: company.reviewedAt !== null,
        }
      : null,
    pending,
  };
}

/** Save the name and job title of the signed-in hiring user. */
export async function saveHiringProfile(
  user: Pick<User, 'id' | 'kind'>,
  input: unknown,
): Promise<void> {
  if (user.kind !== 'hiring') throw errors.forbidden();
  const parsed = hiringProfileSchema.safeParse(input);
  if (!parsed.success)
    throw errors.validation(parsed.error.issues[0]?.message ?? 'Check the form.');
  await inTransaction(async (tx) => {
    await setUserDisplayName(tx, user.id, parsed.data.fullName);
    await upsertHiringProfile(tx, user.id, { jobTitle: parsed.data.jobTitle });
  });
}

export type CodeRequest =
  | { status: 'sent'; email: string }
  /** No company has this domain yet: ask for its name, then call again. Nothing was sent. */
  | { status: 'needs_company'; domain: string };

const codeKey = (userId: number, email: string) => `work:${userId}:${email}`;

/**
 * Send a one-time code to a work address. The address's domain decides the company: an
 * existing one whose stored domain it sits under, or a new one the user names.
 */
export async function requestWorkEmailCode(
  user: Pick<User, 'id' | 'kind' | 'isWorkEmailVerified' | 'companyId'>,
  input: { fullName: string; jobTitle: string; email: string; companyName?: string | undefined },
  options: { ip: string | null; now?: Date | undefined },
): Promise<CodeRequest> {
  const now = options.now ?? new Date();
  if (user.kind !== 'hiring') throw errors.forbidden();
  if (user.isWorkEmailVerified) throw errors.conflict(ALREADY);
  const profile = hiringProfileSchema.safeParse(input);
  if (!profile.success)
    throw errors.validation(profile.error.issues[0]?.message ?? 'Check the form.');
  const parsedEmail = emailSchema.safeParse(input.email);
  if (!parsedEmail.success) throw errors.validation('Enter a valid email address.');
  const email = parsedEmail.data;
  const domain = domainOfEmail(email);
  const base = domain ? registrableDomain(domain) : null;
  if (!domain || !base || isPersonalOrDisposable(domain)) throw errors.validation(NOT_WORK);

  await saveHiringProfile(user, profile.data);
  const company = await findCompanyByDomains(domainAndParents(domain));
  let newCompanyName: string | null = null;
  if (!company) {
    if (!input.companyName?.trim()) return { status: 'needs_company', domain: base };
    const name = companyNameSchema.safeParse(input.companyName);
    if (!name.success) throw errors.validation(name.error.issues[0]?.message ?? 'Check the name.');
    newCompanyName = name.data;
  }

  const config = getConfig();
  const ipHash = options.ip ? hashIp(config.authSecret, options.ip) : null;
  const since = new Date(now.getTime() - RATE_WINDOW_MS);
  const code = generateCode();
  const refused = await inTransaction(async (tx) => {
    // Always person, then address, then network address, so requests never wait on each other.
    await lockKey(tx, `work-email:user:${user.id}`);
    await lockKey(tx, `work-email:address:${email}`);
    if (ipHash) await lockKey(tx, `work-email:ip:${ipHash}`);
    if (await isWorkEmailTaken(tx, email, user.id)) return 'taken';
    if ((await countCodesSince(tx, { userId: user.id }, since)) >= MAX_CODES_PER_EMAIL)
      return 'user';
    if ((await countCodesSince(tx, { email }, since)) >= MAX_CODES_PER_EMAIL) return 'address';
    if (ipHash && (await countCodesSince(tx, { ipHash }, since)) >= MAX_CODES_PER_IP) return 'ip';
    // One live code per person.
    await consumeLiveCodes(tx, user.id, now);
    await insertCode(tx, {
      userId: user.id,
      email,
      companyId: company?.id ?? null,
      newCompanyName,
      codeHash: hashCode(config.authSecret, codeKey(user.id, email), code),
      ipHash,
      expiresAt: new Date(now.getTime() + CODE_TTL_MS),
      now,
    });
    return null;
  });
  if (refused === 'taken') throw errors.conflict(TAKEN);
  if (refused) {
    await recordAudit({
      actorUserId: user.id,
      action: 'hiring.work_email_rate_limited',
      detail: { by: refused },
    });
    throw errors.rateLimited(TOO_MANY);
  }

  await getPorts().notify.send({
    channel: 'email',
    to: email,
    subject: `Your ${config.appName} work email code`,
    body: `Someone asked to confirm this address as their work email on ${config.appName}, to act for ${company?.name ?? newCompanyName} as a hiring user. The code is ${formatCode(code)}. It expires in 10 minutes. If this was not you, ignore this message: nothing happens without the code.`,
  });
  return { status: 'sent', email };
}

export interface WorkEmailConfirmed {
  companyId: number;
  companyName: string;
  /** True when this confirmation added the company. It starts as "not reviewed". */
  created: boolean;
}

/** Check the code the signed-in user was sent. On success they act for the company. */
export async function confirmWorkEmailCode(
  user: Pick<User, 'id' | 'kind'>,
  code: string,
  options: { now?: Date | undefined } = {},
): Promise<WorkEmailConfirmed> {
  const now = options.now ?? new Date();
  if (user.kind !== 'hiring') throw errors.forbidden();
  const parsed = codeSchema.safeParse(code);
  if (!parsed.success) throw errors.validation(INVALID_CODE);
  const { authSecret } = getConfig();

  const outcome = await inTransaction(
    async (tx): Promise<WorkEmailConfirmed | 'invalid' | 'wrong'> => {
      await lockKey(tx, `work-email:user:${user.id}`);
      const person = await lockUser(tx, user.id);
      if (!person || person.kind !== 'hiring') return 'invalid';
      if (person.isWorkEmailVerified) throw errors.conflict(ALREADY);
      const row = await lockLiveCode(tx, user.id);
      const failures = await sumFailuresSince(
        tx,
        user.id,
        new Date(now.getTime() - FAILURE_WINDOW_MS),
      );
      const allowed =
        failures >= MAX_FAILURES_PER_EMAIL ? GUARDED_CODE_ATTEMPTS : MAX_CODE_ATTEMPTS;
      if (!row || !isCodeUsable(row, now, allowed)) {
        // The same work as a real check, so timing says nothing.
        codeMatches(authSecret, 'none', parsed.data, hashCode(authSecret, 'none', '------'));
        return 'invalid';
      }
      if (!codeMatches(authSecret, codeKey(user.id, row.email), parsed.data, row.codeHash)) {
        const attemptCount = row.attemptCount + 1;
        await updateCode(tx, row.id, { attemptCount }, now);
        if (attemptCount >= allowed) {
          await recordAudit(
            { actorUserId: user.id, action: 'hiring.work_email_code_locked', subjectId: row.id },
            tx,
          );
        }
        return 'wrong';
      }
      await updateCode(tx, row.id, { consumedAt: now }, now);

      const domain = domainOfEmail(row.email);
      const base = domain ? registrableDomain(domain) : null;
      if (!domain || !base || isPersonalOrDisposable(domain)) throw errors.validation(NOT_WORK);
      await lockKey(tx, `work-email:address:${row.email}`);
      if (await isWorkEmailTaken(tx, row.email, user.id)) throw errors.conflict(TAKEN);

      // The domain decides the company, again, now: a company may have been added or
      // removed since the code was sent. One writer per domain, so two people confirming
      // at once cannot both add it.
      await lockKey(tx, `company:domain:${base}`);
      let company = await findCompanyByDomains(domainAndParents(domain), tx);
      let created = false;
      if (!company) {
        if (!row.newCompanyName) throw errors.conflict('That company is no longer available.');
        company = await insertCompany(tx, {
          name: row.newCompanyName,
          emailDomain: base,
          createdByUserId: user.id,
        });
        created = true;
      }
      if (!company.domain || !domainBelongsTo(domain, company.domain)) {
        throw errors.conflict('That address does not belong to the company’s domain.');
      }

      await setUserCompany(tx, user.id, company.id, now);
      await upsertHiringProfile(tx, user.id, { workEmail: row.email, workEmailVerifiedAt: now });
      await recordAudit(
        {
          actorUserId: user.id,
          action: 'hiring.work_email_verified',
          subjectType: 'company',
          subjectId: company.id,
          detail: { createdCompany: created },
        },
        tx,
      );
      return { companyId: company.id, companyName: company.name, created };
    },
  );
  if (outcome === 'invalid' || outcome === 'wrong') throw errors.validation(INVALID_CODE);
  return outcome;
}

/**
 * Stop acting for the company. The check ends at once. If nobody verified is left, the
 * roles the company posted on Kaam are closed, so no candidate applies to an empty room.
 */
export async function leaveCompany(
  actor: HiringActor,
  options: { now?: Date } = {},
): Promise<void> {
  const now = options.now ?? new Date();
  const closed = await inTransaction(async (tx) => {
    await lockKey(tx, `work-email:user:${actor.userId}`);
    const person = await lockUser(tx, actor.userId);
    if (!person || person.companyId !== actor.companyId) return 0;
    let closedRoles = 0;
    await setUserCompany(tx, actor.userId, null, now);
    await upsertHiringProfile(tx, actor.userId, { workEmail: null, workEmailVerifiedAt: null });
    if ((await countVerifiedUsers(actor.companyId, tx)) === 0) {
      closedRoles = await closeCompanyPostedRoles(tx, actor.companyId, now);
    }
    await recordAudit(
      {
        actorUserId: actor.userId,
        action: 'hiring.left_company',
        subjectType: 'company',
        subjectId: actor.companyId,
      },
      tx,
    );
    return closedRoles;
  });
  if (closed > 0) await enqueueUnique(ROLES_CHANGED_JOB);
}

export interface TeamMember {
  name: string;
  jobTitle: string | null;
  isYou: boolean;
}

/** Other verified people of the caller's company: name and title only. */
export async function listTeam(actor: HiringActor): Promise<TeamMember[]> {
  const rows = await loadTeam(actor.companyId);
  return rows.map((row) => ({
    name: row.name ?? 'Name not given',
    jobTitle: row.jobTitle || null,
    isYou: row.userId === actor.userId,
  }));
}

/** Does this company have anyone who may act for it right now? */
export async function hasVerifiedHiringUsers(companyId: number): Promise<boolean> {
  return (await countVerifiedUsers(companyId)) > 0;
}

/**
 * The admin flag. There is no admin screen in this build: a developer calls this after
 * checking the company is what it says it is.
 */
export async function markCompanyReviewed(
  companyId: number,
  isReviewed: boolean,
  options: { now?: Date } = {},
): Promise<void> {
  const done = await setCompanyReviewedAt(
    companyId,
    isReviewed ? (options.now ?? new Date()) : null,
  );
  if (!done) throw errors.notFound('That company does not exist.');
  await recordAudit({
    action: isReviewed ? 'company.reviewed' : 'company.review_removed',
    subjectType: 'company',
    subjectId: companyId,
  });
}

/**
 * May candidates be shown this company as verified? Only when an admin has reviewed it
 * and at least one hiring user's work email is checked for it. A company a hiring user
 * added is "not reviewed" until the flag is set, however many people verify for it.
 */
export async function isCompanyShownAsVerified(companyId: number): Promise<boolean> {
  const company = await loadCompanyIdentity(companyId);
  if (!company?.reviewedAt) return false;
  return hasVerifiedHiringUsers(companyId);
}
