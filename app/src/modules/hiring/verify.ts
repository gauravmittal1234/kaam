import { createHmac } from 'node:crypto';
import { z } from 'zod';
import { recordAudit } from '@/lib/audit';
import { formatCode } from '@/lib/auth/codes';
import { emailSchema } from '@/lib/auth/service';
import { getConfig } from '@/lib/config';
import { isSameCompanyName } from '@/lib/company-name';
import type { DbOrTx } from '@/lib/db';
import type { User } from '@/lib/db/schema';
import { errors } from '@/lib/errors';
import { enqueueUnique } from '@/lib/jobs/queue';
import { lockCompanyRoles, ROLES_CHANGED_JOB } from '@/modules/roles';
import { getPorts } from '@/ports/registry';
import type { HiringActor } from './access';
import {
  domainAndParents,
  domainBelongsTo,
  domainOfEmail,
  isPersonalOrDisposable,
  mailboxOf,
  registrableDomain,
} from './domains';
import {
  countVerifiedUsers,
  findCompanyByDomains,
  inTransaction,
  insertCompany,
  insertHeldCompany,
  insertRemovedPerson,
  isRemovedFrom,
  isWorkEmailTaken,
  liftRemovedPerson,
  loadBlockedAddresses,
  loadCompanyIdentity,
  loadCompanyOfClosedUser,
  loadCompanyNames,
  loadHiringProfile,
  loadLapsedUsers,
  loadLatestSignIn,
  loadPendingCode,
  loadOwnHeldCompany,
  loadRemovedPeople,
  loadTeam,
  loadVerifiedPeople,
  lockCompany,
  lockKey,
  lockUser,
  setCompanyReviewedAt,
  setUserCompany,
  setUserDisplayName,
  upsertHiringProfile,
} from './queries';
import { tellCompanyDecision } from './decision-notices';
import { closeCompanyPostedRoles } from './role-queries';
import type { HeldCompanyStatus } from './schema';
import { WORK_EMAIL_RECHECK_DAYS, WORK_EMAIL_RECHECK_NOTICE_DAYS } from './types';
import {
  INVALID_CODE,
  issueWorkEmailCode,
  NOT_WORK,
  parseWorkEmail,
  parseWorkEmailCode,
  redeemWorkEmailCode,
} from './work-email';

/**
 * Proving a work email, and what follows from it: the company a hiring user acts for.
 *
 * The code, its limits and which addresses count are in `work-email.ts`.
 *
 * "Verified" means this check passed, for a set number of days, and nothing more. In
 * particular it does not mean the company is who it says: one added here stays "not
 * reviewed" until a person at Rolish has looked (see `review.ts`).
 */

const DAY_MS = 24 * 60 * 60 * 1000;

const TAKEN = 'That address has already been used to verify another account.';
const REMOVED =
  'This account was taken off that company’s team on Rolish. A colleague there can let you back on the Team page. If nobody can, write to us.';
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
  company: {
    id: number;
    name: string;
    domain: string | null;
    isReviewed: boolean;
    isOnHold: boolean;
    isDeclined: boolean;
  } | null;
  /** When the work email has to be checked again, and whether to start asking. */
  recheck: { by: Date; isDueSoon: boolean } | null;
  /** A company they asked to add whose name was already on Rolish, and what became of it. */
  held: { name: string; domain: string; status: HeldCompanyStatus } | null;
  /** A code that was sent and can still be used. */
  pending: { email: string; expiresAt: Date } | null;
  /**
   * The address they signed in with, when that sign-in counts as the check (`confirmBySignIn`),
   * and the company on Rolish it belongs to, if there is one.
   */
  signIn: { email: string; domain: string; companyName: string | null } | null;
}

/** What a hiring user sees about their own account. */
export async function getHiringAccount(
  user: Pick<User, 'id' | 'displayName' | 'companyId' | 'isWorkEmailVerified'>,
  options: { now?: Date } = {},
): Promise<HiringAccount> {
  const now = options.now ?? new Date();
  const profile = await loadHiringProfile(user.id);
  const company =
    user.isWorkEmailVerified && user.companyId ? await loadCompanyIdentity(user.companyId) : null;
  const pending = await loadPendingCode(user.id, now);
  const checkedAt = company
    ? (profile?.workEmailRecheckedAt ?? profile?.workEmailVerifiedAt ?? null)
    : null;
  const by = checkedAt && new Date(checkedAt.getTime() + WORK_EMAIL_RECHECK_DAYS * DAY_MS);
  const proven = company ? null : await provenSignInAddress(user.id, now);
  const joins = proven && (await findCompanyByDomains(domainAndParents(proven.domain)));
  return {
    signIn: proven && {
      email: proven.email,
      domain: proven.base,
      companyName: joins?.name ?? null,
    },
    displayName: user.displayName,
    jobTitle: profile?.jobTitle || null,
    workEmail: company ? (profile?.workEmail ?? null) : null,
    verifiedAt: company ? (profile?.workEmailVerifiedAt ?? null) : null,
    company: company
      ? {
          id: company.id,
          name: company.name,
          domain: company.domain,
          isReviewed: company.isReviewed,
          isOnHold: company.isOnHold,
          isDeclined: company.isDeclined,
        }
      : null,
    recheck: by && {
      by,
      isDueSoon: by.getTime() - now.getTime() < WORK_EMAIL_RECHECK_NOTICE_DAYS * DAY_MS,
    },
    held: company ? null : await loadOwnHeldCompany(user.id),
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
  const profile = hiringProfileSchema.safeParse(input);
  if (!profile.success)
    throw errors.validation(profile.error.issues[0]?.message ?? 'Check the form.');
  const parsedEmail = emailSchema.safeParse(input.email);
  if (!parsedEmail.success) throw errors.validation('Enter a valid email address.');
  // Someone already verified may only prove the same address again.
  if (
    user.isWorkEmailVerified &&
    (await loadHiringProfile(user.id))?.workEmail !== parsedEmail.data
  ) {
    throw errors.conflict(ALREADY);
  }
  const { email, domain, base } = parseWorkEmail(parsedEmail.data);

  await saveHiringProfile(user, profile.data);
  const company = await findCompanyByDomains(domainAndParents(domain));
  let newCompanyName: string | null = null;
  if (!company) {
    if (!input.companyName?.trim()) return { status: 'needs_company', domain: base };
    const name = companyNameSchema.safeParse(input.companyName);
    if (!name.success) throw errors.validation(name.error.issues[0]?.message ?? 'Check the name.');
    newCompanyName = name.data;
  }

  const { code, isTaken } = await issueWorkEmailCode(
    {
      userId: user.id,
      email,
      companyId: company?.id ?? null,
      newCompanyName,
      isTaken: (tx) => isWorkEmailTaken(tx, email, user.id),
      limitAction: 'hiring.work_email_rate_limited',
    },
    { ip: options.ip, now },
  );

  const config = getConfig();
  await getPorts().notify.send({
    channel: 'email',
    to: email,
    subject: `Your ${config.appName} work email code`,
    body: isTaken
      ? `Someone asked to confirm this address as their work email on ${config.appName}, but it is already the work email of another hiring account there. If that account is yours, sign in to it, or leave the company from its Company page first. If this was not you, ignore this message: nothing has changed.`
      : `Someone asked to confirm this address as their work email on ${config.appName}, to act for ${company?.isReviewed ? company.name : `the company at ${base}`} as a hiring user. The code is ${formatCode(code)}. It expires in 10 minutes. If this was not you, ignore this message: nothing happens without the code.`,
  });
  return { status: 'sent', email };
}

export interface WorkEmailConfirmed {
  companyId: number;
  companyName: string;
  /** True when this confirmation added the company. It starts as "not reviewed". */
  created: boolean;
}

/** The address was proven, but the company's name is already on Rolish: a person decides. */
export interface WorkEmailHeld {
  held: true;
  companyName: string;
}

/**
 * Check the code the signed-in user was sent. On success they act for the company, or, if
 * they named a new company whose name is already on Rolish, nobody acts for anything until
 * Rolish has looked.
 */
export async function confirmWorkEmailCode(
  user: Pick<User, 'id' | 'kind'>,
  code: string,
  options: { now?: Date | undefined } = {},
): Promise<WorkEmailConfirmed | WorkEmailHeld> {
  const now = options.now ?? new Date();
  if (user.kind !== 'hiring') throw errors.forbidden();
  const typed = parseWorkEmailCode(code);

  const outcome = await inTransaction(
    async (tx): Promise<WorkEmailConfirmed | WorkEmailHeld | 'invalid'> => {
      await lockKey(tx, `work-email:user:${user.id}`);
      const person = await lockUser(tx, user.id);
      if (!person || person.kind !== 'hiring') return 'invalid';
      const row = await redeemWorkEmailCode(
        tx,
        { userId: user.id, code: typed, lockedAction: 'hiring.work_email_code_locked' },
        now,
      );
      if (!row) return 'invalid';

      if (person.isWorkEmailVerified) {
        // The same address, proven again: only the date moves.
        const profile = await loadHiringProfile(user.id, tx);
        const company = person.companyId ? await loadCompanyIdentity(person.companyId, tx) : null;
        if (!company || profile?.workEmail !== row.email) throw errors.conflict(ALREADY);
        await upsertHiringProfile(tx, user.id, { workEmailRecheckedAt: now });
        await recordAudit(
          {
            actorUserId: user.id,
            action: 'hiring.work_email_rechecked',
            subjectType: 'company',
            subjectId: company.id,
          },
          tx,
        );
        return { companyId: company.id, companyName: company.name, created: false };
      }

      return joinCompanyOf(
        tx,
        { userId: user.id, email: row.email, newCompanyName: row.newCompanyName },
        now,
      );
    },
  );
  if (outcome === 'invalid') throw errors.validation(INVALID_CODE);
  return outcome;
}

/**
 * What follows from an address that was just proven, by its code or by the sign-in code: the
 * person acts for the company its domain belongs to, or waits for Rolish. The caller holds the
 * `work-email:user:<id>` lock and the person's row.
 */
async function joinCompanyOf(
  tx: DbOrTx,
  who: { userId: number; email: string; newCompanyName: string | null },
  now: Date,
): Promise<WorkEmailConfirmed | WorkEmailHeld> {
  const { userId, email } = who;
  const domain = domainOfEmail(email);
  const base = domain ? registrableDomain(domain) : null;
  if (!domain || !base || isPersonalOrDisposable(domain)) throw errors.validation(NOT_WORK);
  await lockKey(tx, `work-email:address:${mailboxOf(email)}`);
  if (await isWorkEmailTaken(tx, email, userId)) throw errors.conflict(TAKEN);

  // The domain decides the company, again, now: a company may have been added or
  // removed since the code was sent. One writer per domain, so two people confirming
  // at once cannot both add it.
  await lockKey(tx, `company:domain:${base}`);
  let company = await findCompanyByDomains(domainAndParents(domain), tx);
  let created = false;
  if (!company) {
    const name = who.newCompanyName;
    if (!name) throw errors.conflict('That company is no longer available.');
    // One new name at a time, so two people cannot both add it.
    await lockKey(tx, 'company:new-name');
    const same = (await loadCompanyNames(tx)).find((item) => isSameCompanyName(item.name, name));
    if (same) {
      await insertHeldCompany(
        tx,
        { userId: userId, name, emailDomain: base, matchedCompanyId: same.id },
        now,
      );
      await recordAudit(
        {
          actorUserId: userId,
          action: 'hiring.company_held',
          subjectType: 'company',
          subjectId: same.id,
        },
        tx,
      );
      return { held: true, companyName: name };
    }
    company = await insertCompany(tx, {
      name,
      emailDomain: base,
      createdByUserId: userId,
    });
    created = true;
  }
  if (!company.domain || !domainBelongsTo(domain, company.domain)) {
    throw errors.conflict('That address does not belong to the company’s domain.');
  }
  const workEmailHash = hashOf(email);
  if (
    (await isRemovedFrom(tx, { companyId: company.id, userId: userId, workEmailHash })) ||
    (await isBlockedMailbox(tx, company.id, email))
  ) {
    throw errors.conflict(REMOVED);
  }

  await setUserCompany(tx, userId, company.id, now);
  await upsertHiringProfile(tx, userId, {
    workEmail: email,
    workEmailVerifiedAt: now,
    workEmailRecheckedAt: null,
  });
  await recordAudit(
    {
      actorUserId: userId,
      action: 'hiring.work_email_verified',
      subjectType: 'company',
      subjectId: company.id,
      detail: { createdCompany: created },
    },
    tx,
  );
  return { companyId: company.id, companyName: company.name, created };
}

/** How fresh a sign-in has to be to count as the check of the address it was made with. */
const SIGN_IN_COUNTS_MS = DAY_MS;

/**
 * The address they signed in with, when that already shows a work email: it is one by the same
 * rules, and the code sent to it was typed in within the last day. Older sign-ins do not count,
 * because a session outlives a job: then the ordinary code is sent.
 */
async function provenSignInAddress(
  userId: number,
  now: Date,
  tx?: DbOrTx,
): Promise<{ email: string; domain: string; base: string } | null> {
  const signIn = await loadLatestSignIn(userId, now, tx);
  if (!signIn || now.getTime() - signIn.at.getTime() > SIGN_IN_COUNTS_MS) return null;
  const domain = domainOfEmail(signIn.email);
  const base = domain ? registrableDomain(domain) : null;
  if (!domain || !base || isPersonalOrDisposable(domain)) return null;
  return { email: signIn.email, domain, base };
}

/**
 * The first check for somebody who signed in with a code to their work address: that code is the
 * proof, so no second one is sent. Everything else is as in `confirmWorkEmailCode`: the same
 * locks, one account per address, people who were removed stay out, and a new company waits for
 * Rolish.
 */
export async function confirmBySignIn(
  user: Pick<User, 'id' | 'kind'>,
  input: { fullName: string; jobTitle: string; companyName?: string | undefined },
  options: { now?: Date | undefined } = {},
): Promise<WorkEmailConfirmed | WorkEmailHeld> {
  const now = options.now ?? new Date();
  if (user.kind !== 'hiring') throw errors.forbidden();
  const profile = hiringProfileSchema.safeParse(input);
  if (!profile.success)
    throw errors.validation(profile.error.issues[0]?.message ?? 'Check the form.');
  let newCompanyName: string | null = null;
  if (input.companyName?.trim()) {
    const name = companyNameSchema.safeParse(input.companyName);
    if (!name.success) throw errors.validation(name.error.issues[0]?.message ?? 'Check the name.');
    newCompanyName = name.data;
  }
  return inTransaction(async (tx) => {
    await lockKey(tx, `work-email:user:${user.id}`);
    const person = await lockUser(tx, user.id);
    if (!person || person.kind !== 'hiring') throw errors.forbidden();
    if (person.isWorkEmailVerified) throw errors.conflict(ALREADY);
    const address = await provenSignInAddress(user.id, now, tx);
    if (!address) throw errors.conflict('Ask for a code to your work email first.');
    if (!newCompanyName && !(await findCompanyByDomains(domainAndParents(address.domain), tx))) {
      throw errors.validation('Enter the company’s name.');
    }
    await setUserDisplayName(tx, user.id, profile.data.fullName);
    await upsertHiringProfile(tx, user.id, { jobTitle: profile.data.jobTitle });
    return joinCompanyOf(tx, { userId: user.id, email: address.email, newCompanyName }, now);
  });
}

/**
 * End one person's check. If nobody verified is left, the roles the company posted on Rolish
 * are closed, so no candidate applies to an empty room. Returns how many were closed.
 */
export async function endCheck(
  tx: DbOrTx,
  who: { userId: number; companyId: number },
  now: Date,
): Promise<number> {
  // One at a time per company, so the last two people leaving together cannot each count
  // the other. The same lock posting, editing and reopening a role take.
  await lockCompanyRoles(tx, who.companyId);
  await setUserCompany(tx, who.userId, null, now);
  await upsertHiringProfile(tx, who.userId, {
    workEmail: null,
    workEmailVerifiedAt: null,
    workEmailRecheckedAt: null,
  });
  if ((await countVerifiedUsers(who.companyId, tx)) > 0) return 0;
  return closeCompanyPostedRoles(tx, who.companyId, now);
}

const keyedHash = (email: string): string =>
  createHmac('sha256', getConfig().authSecret).update(`removed-work-email:${email}`).digest('hex');
/** Lets the same mailbox be recognised later without keeping the address. */
export const hashOf = (email: string): string => keyedHash(mailboxOf(email));

/**
 * Blocks made before `hashOf` left the tag out have the hash of "bob+2@". Which address that was is
 * found among those the person used here, and only the one with that hash counts: a code asked for
 * at a colleague's address keeps nobody out.
 */
async function isBlockedMailbox(tx: DbOrTx, companyId: number, email: string): Promise<boolean> {
  const mailbox = mailboxOf(email);
  return (await loadBlockedAddresses(tx, companyId)).some(({ hash, emails }) =>
    emails.some((used) => mailboxOf(used) === mailbox && keyedHash(used) === hash),
  );
}

/** For staff only: who acts for a company, and who was stopped from doing so. */
export async function listCompanyPeople(companyId: number) {
  const company = await loadCompanyIdentity(companyId);
  if (!company) throw errors.notFound('That company does not exist.');
  const [verified, removed] = await Promise.all([
    loadVerifiedPeople(companyId),
    loadRemovedPeople(companyId),
  ]);
  return { company, verified, removed };
}

/**
 * For staff only: end one person's check for a company. Neither they nor the same mailbox
 * under another account can pass it again until staff let them back. Their colleagues and
 * the company's review stay as they are.
 */
export async function removeCompanyPerson(
  who: { companyId: number; userId: number },
  options: { by: string; now?: Date },
): Promise<void> {
  const now = options.now ?? new Date();
  const closed = await inTransaction(async (tx) => {
    await lockKey(tx, `work-email:user:${who.userId}`);
    const person = await lockUser(tx, who.userId);
    if (
      person?.kind !== 'hiring' ||
      !person.isWorkEmailVerified ||
      person.companyId !== who.companyId
    ) {
      throw errors.notFound('That person does not act for that company.');
    }
    const email = (await loadHiringProfile(who.userId, tx))?.workEmail;
    const closedRoles = await endCheck(tx, who, now);
    await insertRemovedPerson(
      tx,
      { ...who, workEmailHash: email ? hashOf(email) : null, removedBy: options.by },
      now,
    );
    await recordAudit(
      {
        action: 'hiring.person_removed',
        subjectType: 'company',
        subjectId: who.companyId,
        detail: { userId: who.userId, by: options.by },
      },
      tx,
    );
    return closedRoles;
  });
  if (closed > 0) await enqueueUnique(ROLES_CHANGED_JOB);
}

/** For staff only: let a removed person check their work email for the company again. */
export async function letPersonBack(
  who: { companyId: number; userId: number },
  options: { by: string; now?: Date },
): Promise<void> {
  await inTransaction(async (tx) => {
    if (!(await liftRemovedPerson(tx, who, options.now ?? new Date()))) {
      throw errors.notFound('That person was not removed from that company.');
    }
    await recordAudit(
      {
        action: 'hiring.person_let_back',
        subjectType: 'company',
        subjectId: who.companyId,
        detail: { userId: who.userId, by: options.by },
      },
      tx,
    );
  });
}

/** Stop acting for the company. The check ends at once. */
export async function leaveCompany(
  actor: HiringActor,
  options: { now?: Date } = {},
): Promise<void> {
  const now = options.now ?? new Date();
  const closed = await inTransaction(async (tx) => {
    await lockKey(tx, `work-email:user:${actor.userId}`);
    const person = await lockUser(tx, actor.userId);
    if (!person || person.companyId !== actor.companyId) return 0;
    const closedRoles = await endCheck(tx, actor, now);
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

/** For account deletion, once the account is closed: they no longer act for any company. */
export async function endCheckOfClosedAccount(userId: number, now: Date): Promise<void> {
  const closed = await inTransaction(async (tx) => {
    await lockKey(tx, `work-email:user:${userId}`);
    const companyId = await loadCompanyOfClosedUser(tx, userId);
    return companyId === null ? 0 : endCheck(tx, { userId, companyId }, now);
  });
  if (closed > 0) await enqueueUnique(ROLES_CHANGED_JOB);
}

/**
 * The recurring look: a work email not checked for `WORK_EMAIL_RECHECK_DAYS` no longer
 * proves anything, so the person stops acting for the company until they check it again.
 * Safe to run at any time. Returns how many lapsed.
 */
export async function lapseWorkEmails(options: { now?: Date } = {}): Promise<number> {
  const now = options.now ?? new Date();
  const before = new Date(now.getTime() - WORK_EMAIL_RECHECK_DAYS * DAY_MS);
  let lapsed = 0;
  let closed = 0;
  for (const who of await loadLapsedUsers(before)) {
    await inTransaction(async (tx) => {
      await lockKey(tx, `work-email:user:${who.userId}`);
      const person = await lockUser(tx, who.userId);
      const profile = await loadHiringProfile(who.userId, tx);
      const checkedAt = profile?.workEmailRecheckedAt ?? profile?.workEmailVerifiedAt;
      // Read again under the lock: they may have checked it, or left, since.
      if (person?.companyId !== who.companyId || !checkedAt || checkedAt >= before) return;
      closed += await endCheck(tx, who, now);
      lapsed += 1;
      await recordAudit(
        {
          actorUserId: who.userId,
          action: 'hiring.work_email_lapsed',
          subjectType: 'company',
          subjectId: who.companyId,
        },
        tx,
      );
    });
  }
  if (closed > 0) await enqueueUnique(ROLES_CHANGED_JOB);
  return lapsed;
}

export interface TeamMember {
  userId: number;
  name: string;
  jobTitle: string | null;
  isYou: boolean;
  /** When their work email was last checked. */
  checkedAt: Date | null;
  /** Open roles they posted here. */
  openRoles: number;
  /** The two newest of them. */
  roleTitles: string[];
  /** Scorecards they handed in. */
  cardsIn: number;
  /** People they invited to talk. */
  invitesOut: number;
}

/** The verified people of the caller's company, never with an address. */
export async function listTeam(actor: HiringActor): Promise<TeamMember[]> {
  const rows = await loadTeam(actor.companyId);
  return rows.map((row) => ({
    userId: row.userId,
    name: row.name ?? 'Name not given',
    jobTitle: row.jobTitle || null,
    isYou: row.userId === actor.userId,
    checkedAt: row.checkedAt,
    openRoles: row.openRoles,
    roleTitles: row.roleTitles,
    cardsIn: row.cardsIn,
    invitesOut: row.invitesOut,
  }));
}

/**
 * May this company be given applications and sent pitches right now? Only a reviewed one
 * with someone whose work email is checked.
 */
export async function canReceiveOnRolish(companyId: number): Promise<boolean> {
  const company = await loadCompanyIdentity(companyId);
  return company?.isReviewed === true && (await countVerifiedUsers(companyId)) > 0;
}

/**
 * Mark a company a hiring user added as reviewed, or as not looked at yet. Returns whether
 * that changed anything: when it did not, nothing is written, the audit log included. The
 * company's verified people are emailed about an approval, once. To
 * stop a company, put it on hold (`holdCompany` in `@/modules/companies`).
 */
export async function markCompanyReviewed(
  companyId: number,
  isReviewed: boolean,
  options: {
    now?: Date;
    /** What the person who decides had before them: a team can change both at any moment. */
    seen?: { name: string; website: string | null };
  } = {},
): Promise<boolean> {
  return inTransaction(async (tx) => {
    const company = await lockCompany(tx, companyId);
    if (!company) throw errors.notFound('That company does not exist.');
    const { seen } = options;
    if (seen && (seen.name !== company.name || seen.website !== company.websiteDomain)) {
      throw errors.conflict('Its team has just changed its name or website. Open it again.');
    }
    if (company.heldAt) throw errors.conflict('That company is on hold. Lift the hold first.');
    // One that Rolish listed itself always counts as reviewed.
    if (company.createdByUserId === null || (company.reviewedAt !== null) === isReviewed) {
      return false;
    }
    await setCompanyReviewedAt(tx, companyId, isReviewed ? (options.now ?? new Date()) : null);
    if (isReviewed) await tellCompanyDecision(tx, companyId, 'approved');
    await recordAudit(
      {
        action: isReviewed ? 'company.reviewed' : 'company.review_removed',
        subjectType: 'company',
        subjectId: companyId,
      },
      tx,
    );
    return true;
  });
}
