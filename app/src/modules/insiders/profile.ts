import { createHmac } from 'node:crypto';
import { z } from 'zod';
import { recordAudit } from '@/lib/audit';
import { formatCode } from '@/lib/auth/codes';
import { getConfig } from '@/lib/config';
import { inSqlTransaction, lockKey, sqlPool } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import {
  findCompanyForEmail,
  INVALID_CODE,
  issueWorkEmailCode,
  isWorkEmailTaken,
  parseWorkEmail,
  parseWorkEmailCode,
  pendingWorkEmailCode,
  redeemWorkEmailCode,
  withWorkEmailLock,
  WORK_EMAIL_RECHECK_DAYS,
} from '@/modules/hiring';
import { getPorts } from '@/ports/registry';
import { assertCandidate, checkedSince, sitsAtCompany } from './access';
import {
  ABOUT_MAX,
  INSIDER_TERMS,
  INSIDER_TERMS_VERSION,
  kindFor,
  LANGUAGES,
  MAX_CHANGES,
  MAX_WEEKLY_WINDOWS,
  SESSION_KINDS,
  SLOT_STEP_MINUTES,
  TOPICS,
  type InsiderTerm,
  type Language,
  type Prices,
  type SessionMinutes,
  type Topic,
} from './constants';
import { isExcludedEmployer } from './employers';
import { parseInput } from './input';
import {
  isWorkHashTaken,
  loadCompanyRow,
  loadHours,
  loadProfileOf,
  pricesOf,
  replaceHours,
  saveProfileRow,
  setPausedRow,
  setWorkCheck,
  stopProfile,
  type ProfileRow,
} from './queries';
import { indiaDateOf, isRealDate, type AvailabilityChange, type WeeklyHours } from './schedule';
import { cancelAllOf } from './sessions';

/** Becoming an insider: the profile, the work-email check, the hours, and stopping. */

interface At {
  now?: Date;
}

/** Ways round Rolish have no place on a public page, and neither does anything private. */
const CONTACT = /https?:|www\.|[^\s@]+@[^\s@]+\.[a-z]{2,}|(?:\+?\d[\s().-]?){9,}/i;
const publicText = (max: number, what: string) =>
  z
    .string()
    .trim()
    .max(max, `Keep ${what} under ${max} characters.`)
    .refine((text) => !CONTACT.test(text), 'Leave out links, email addresses and phone numbers.');
const chosen = <T extends string | number>(values: readonly T[], message: string) =>
  z
    .array(z.literal(values as readonly [T, ...T[]], message), message)
    .min(1, message)
    .transform((list) => [...new Set(list)] as T[]);

const profileSchema = z.object({
  firstName: z
    .string()
    .trim()
    .regex(/^[\p{L}\p{M}'’-]{2,40}$/u, 'Enter your first name only, one word.'),
  roleTitle: publicText(120, 'your role').refine((text) => text.length >= 2, 'Enter your role.'),
  about: publicText(ABOUT_MAX, 'this').default(''),
  topics: chosen(TOPICS, 'Pick at least one topic.'),
  languages: chosen(LANGUAGES, 'Pick at least one language.'),
  sessionMinutes: chosen(
    SESSION_KINDS.map((kind) => kind.minutes),
    'Pick at least one session length.',
  ),
  /** By length. A length without one gets the usual price. */
  prices: z.record(z.string(), z.number()).default({}),
  terms: z.partialRecord(
    z.enum(Object.keys(INSIDER_TERMS) as [InsiderTerm, ...InsiderTerm[]]),
    z.boolean(),
  ),
});

export const lockInsider = (userId: number) => `insider-profile:${userId}`;

export async function saveInsiderProfile(
  userId: number,
  input: unknown,
  { now = new Date() }: At = {},
): Promise<void> {
  await assertCandidate(userId);
  const { terms, prices, ...values } = parseInput(profileSchema, input);
  const isAgreed = Object.keys(INSIDER_TERMS).every((term) => terms[term as InsiderTerm] === true);
  if (!isAgreed) {
    throw errors.validation('Read and tick each statement. All of them are needed.');
  }
  const pricesPaise = values.sessionMinutes.map((minutes) => {
    const kind = kindFor(minutes);
    const price = prices[minutes] ?? kind?.pricePaise;
    if (!price || !kind?.prices.some((one) => one === price)) {
      throw errors.validation('Pick one of the prices shown for each length.');
    }
    return price;
  });
  await inSqlTransaction(async (tx) => {
    await lockKey(tx, lockInsider(userId));
    await saveProfileRow(
      tx,
      { userId, ...values, pricesPaise, termsVersion: INSIDER_TERMS_VERSION },
      now,
    );
  });
  await recordAudit({
    actorUserId: userId,
    action: 'insider.profile_saved',
    detail: { terms: INSIDER_TERMS_VERSION },
  });
}

async function requireOwn(userId: number): Promise<ProfileRow> {
  const own = await loadProfileOf(userId);
  if (!own || own.deletedAt) throw errors.conflict('Save your details first.');
  return own;
}

// --- the work-email check ------------------------------------------------------

/** What is kept of a work address: enough to see the same one again, and no more. */
export const hashWorkEmail = (email: string): string =>
  createHmac('sha256', getConfig().authSecret).update(`insider-work:${email}`).digest('hex');

const EXCLUDED =
  'People who work for government bodies, public sector companies or regulators cannot be insiders: taking payment for this could break the law for them.';
const SUSPENDED = 'Rolish has suspended your insider profile.';

export async function requestInsiderWorkCode(
  userId: number,
  emailInput: unknown,
  options: { ip: string | null; now?: Date },
): Promise<{ email: string; companyName: string }> {
  const person = await assertCandidate(userId);
  const now = options.now ?? new Date();
  const own = await requireOwn(userId);
  if (own.suspendedAt) throw errors.conflict(SUSPENDED);
  // Before anything else is said about the address, and before it is known to be one of ours.
  const typed = typeof emailInput === 'string' ? emailInput.trim().toLowerCase() : '';
  const typedDomain = typed.split('@')[1] ?? null;
  if (isExcludedEmployer({ name: '', domain: typedDomain })) throw errors.validation(EXCLUDED);
  const { email, domain } = parseWorkEmail(emailInput);
  const company = await findCompanyForEmail(email);
  if (company && isExcludedEmployer({ name: company.name, domain })) {
    throw errors.validation(EXCLUDED);
  }
  if (!company?.isReviewed) {
    throw errors.validation(
      'We do not know a company on Rolish with that address yet, so we cannot check it. Insiders can only be at companies already on Rolish.',
    );
  }
  const row = await loadCompanyRow(company.id);
  if (row && sitsAtCompany(person.email, row)) {
    throw errors.conflict(
      'You sign in to Rolish with an address at this company, and messages about sessions would go there. Use an account with a personal sign-in address.',
    );
  }
  // Looked up again when the code is confirmed, so a race here only wastes a code.
  const isInsiders = await isWorkHashTaken(sqlPool(), hashWorkEmail(email), userId);
  const { code } = await issueWorkEmailCode(
    {
      userId,
      email,
      companyId: company.id,
      isTaken: async (tx) => isInsiders || (await isWorkEmailTaken(tx, email, userId)),
      limitAction: 'insider.work_email_rate_limited',
    },
    { ip: options.ip, now },
  );
  const { appName } = getConfig();
  // The employer's mail system can read this, so it says nothing about what the code is for.
  // For an address that is taken the code is dead, and the words are the same: whoever reads
  // staff mail must not learn that a colleague is here.
  await getPorts().notify.send({
    channel: 'email',
    to: email,
    subject: `Your ${appName} code`,
    body: `Your code is ${formatCode(code)}. It works for 10 minutes and confirms this email address. An address can be confirmed by one account only.\n\nIf you did not ask for it, ignore this message.\n\n${appName}`,
  });
  return { email, companyName: company.name };
}

export async function confirmInsiderWorkCode(
  userId: number,
  codeInput: unknown,
  { now = new Date() }: At = {},
): Promise<{ companyName: string }> {
  await assertCandidate(userId);
  await requireOwn(userId);
  const code = parseWorkEmailCode(codeInput);
  // A wrong try must be saved, so it is returned and refused after the transaction.
  const passed = await withWorkEmailLock(userId, async (tx) => {
    const row = await redeemWorkEmailCode(
      tx,
      { userId, code, lockedAction: 'insider.work_email_code_locked' },
      now,
    );
    if (!row?.companyId) return null;
    return {
      companyId: row.companyId,
      hash: hashWorkEmail(row.email),
      isHiring: await isWorkEmailTaken(tx, row.email, userId),
    };
  });
  if (!passed) throw errors.validation(INVALID_CODE);
  await inSqlTransaction(async (tx) => {
    await lockKey(tx, `insider-work:${passed.hash}`);
    // Taken since the code was sent: refused in the words of a wrong code, which say nothing.
    if (passed.isHiring || (await isWorkHashTaken(tx, passed.hash, userId))) {
      throw errors.validation(INVALID_CODE);
    }
    const check = { companyId: passed.companyId, hash: passed.hash, at: now };
    if (!(await setWorkCheck(tx, userId, check))) {
      throw errors.conflict('Your insider profile is stopped or suspended, so nothing was saved.');
    }
  });
  await recordAudit({
    actorUserId: userId,
    action: 'insider.work_email_checked',
    subjectType: 'company',
    subjectId: passed.companyId,
  });
  return { companyName: (await loadCompanyRow(passed.companyId))?.name ?? '' };
}

// --- hours -----------------------------------------------------------------------

const minute = z
  .number()
  .int()
  .min(0)
  .max(24 * 60, 'Times end at midnight. Add the next day for later hours.')
  .refine((value) => value % SLOT_STEP_MINUTES === 0, 'Use times on the hour or half hour.');
const window = { startMinute: minute, endMinute: minute };
const inOrder = (row: { startMinute: number; endMinute: number }) =>
  row.startMinute < row.endMinute;
const ORDER = 'Each time has to end after it starts.';
const hoursSchema = z.object({
  weekly: z
    .array(z.object({ weekday: z.number().int().min(1).max(7), ...window }).refine(inOrder, ORDER))
    .max(MAX_WEEKLY_WINDOWS, `Use ${MAX_WEEKLY_WINDOWS} weekly times or fewer.`),
  changes: z
    .array(
      z
        .object({
          onDate: z.string().refine(isRealDate, 'Enter a real date.'),
          isAvailable: z.boolean(),
          ...window,
        })
        .refine(inOrder, ORDER),
    )
    .max(MAX_CHANGES, `Use ${MAX_CHANGES} changes or fewer.`),
});

/** Replace the hours. Sessions already booked stay as they are. */
export async function saveAvailability(
  userId: number,
  input: unknown,
  { now = new Date() }: At = {},
): Promise<void> {
  await assertCandidate(userId);
  const hours = parseInput(hoursSchema, input);
  const own = await requireOwn(userId);
  const today = indiaDateOf(now);
  await inSqlTransaction(async (tx) => {
    await lockKey(tx, lockInsider(userId));
    await replaceHours(tx, own.id, {
      weekly: hours.weekly,
      changes: hours.changes.filter((change) => change.onDate >= today),
    });
  });
}

// --- the insider's own view --------------------------------------------------------

export const checkEndOf = (checkedAt: Date): Date =>
  new Date(checkedAt.getTime() + WORK_EMAIL_RECHECK_DAYS * 24 * 60 * 60 * 1000);

export interface OwnInsider {
  insiderId: number;
  firstName: string;
  roleTitle: string;
  about: string;
  topics: Topic[];
  languages: Language[];
  sessionMinutes: SessionMinutes[];
  prices: Prices;
  hasCurrentTerms: boolean;
  companyName: string | null;
  /** When the check of the work email runs out. Null when there is none that counts. */
  checkEndsAt: Date | null;
  /** The first thing that stops them being shown, or "listed". */
  state: 'suspended' | 'company_on_hold' | 'needs_check' | 'paused' | 'needs_hours' | 'listed';
  /** A code was sent and can still be typed in. */
  isCodePending: boolean;
  weekly: WeeklyHours[];
  changes: AvailabilityChange[];
}

export async function getOwnInsider(
  userId: number,
  { now = new Date() }: At = {},
): Promise<OwnInsider | null> {
  await assertCandidate(userId);
  const own = await loadProfileOf(userId);
  if (!own || own.deletedAt) return null;
  const [hours, code] = await Promise.all([
    loadHours([own.id], indiaDateOf(now)),
    pendingWorkEmailCode(userId, now),
  ]);
  const { weekly, changes } = hours.get(own.id) ?? { weekly: [], changes: [] };
  const checkedAt = own.workEmailCheckedAt;
  const isChecked = checkedAt !== null && checkedAt > checkedSince(now);
  const state = own.suspendedAt
    ? 'suspended'
    : !isChecked
      ? 'needs_check'
      : !own.isCompanyReviewed
        ? 'company_on_hold'
        : own.isPaused
          ? 'paused'
          : weekly.length === 0 && !changes.some((change) => change.isAvailable)
            ? 'needs_hours'
            : 'listed';
  return {
    insiderId: own.id,
    firstName: own.firstName,
    roleTitle: own.roleTitle,
    about: own.about,
    topics: own.topics,
    languages: own.languages,
    sessionMinutes: own.sessionMinutes,
    prices: pricesOf(own),
    hasCurrentTerms: own.termsVersion === INSIDER_TERMS_VERSION,
    companyName: own.companyName,
    checkEndsAt: isChecked ? checkEndOf(checkedAt) : null,
    state,
    isCodePending: code !== null,
    weekly,
    changes,
  };
}

/** Hide from the list for a while. Booked sessions stay. */
export async function setPaused(userId: number, isPaused: boolean): Promise<void> {
  await assertCandidate(userId);
  if (!(await setPausedRow(userId, isPaused))) throw errors.conflict('Save your details first.');
}

/** Stop being an insider: hidden at once, and every coming session cancelled and refunded. */
export async function stopBeingInsider(
  userId: number,
  { now = new Date() }: At = {},
): Promise<void> {
  await assertCandidate(userId);
  const insiderId = await inSqlTransaction(async (tx) => {
    await lockKey(tx, lockInsider(userId));
    return stopProfile(tx, userId, now);
  });
  if (insiderId === null) return;
  await cancelAllOf(insiderId, 'insider_cancelled', now);
  await recordAudit({ actorUserId: userId, action: 'insider.stopped' });
}
