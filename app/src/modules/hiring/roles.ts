import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { recordAudit } from '@/lib/audit';
import type { DbOrTx } from '@/lib/db';
import {
  ENGAGEMENTS,
  MAX_CONTRACT_MONTHS,
  PAY_PERIODS_FOR,
  type Engagement,
} from '@/lib/engagement';
import { errors } from '@/lib/errors';
import { enqueueUnique } from '@/lib/jobs/queue';
import { isPlainHttpsLink } from '@/lib/web-link';
import { takeOne } from '@/modules/plans';
import {
  getPostedRoleRef,
  lockCompanyRoles,
  ROLES_CHANGED_JOB,
  savePostedRole,
  setPostedRoleOpen,
} from '@/modules/roles';
import type { FeedPay, FeedRole } from '@/ports/job-feed';
import type { HiringActor } from './access';
import { HOME_CURRENCY, isCurrency } from '@/lib/currencies';
import { payProblem, widePay } from '@/lib/pay-figures';
import { MAX_ROLE_PLACES, readRolePlace, rolePlaceProblem } from '@/modules/roles/role-place';
import { composeDescription } from './posted-text';
import { inTransaction, loadCompanyIdentity, lockKey } from './queries';
import {
  loadRoleQuestions,
  questionsSchema,
  saveRoleQuestions,
  type RoleQuestion,
} from './questions';
import {
  countApplicationsByStage,
  countArrivalsByDay,
  countPostsSince,
  loadApplyMethod,
  loadCompanyRoleRows,
  loadPosted,
  loadRolePlaces,
  savePosted,
} from './role-queries';
import {
  APPLY_METHODS,
  WORK_MODES,
  type ApplicationStage,
  type ApplyMethod,
  type WorkMode,
} from './schema';
import { assertNotOnHold, lockActorCompany } from './standing';
import { DESCRIPTION_LIMIT, MAX_SKILLS, ROLE_POSTS_PER_DAY, emptyStageCounts } from './types';

/**
 * Roles a verified hiring user posts for their own company. What they type is kept in
 * `posted_roles`; what candidates read is a `roles` row written through the same path as
 * job-board roles, marked as posted on Rolish. A role read from a public job board can be
 * seen here but never changed.
 */

const NOT_FOUND = 'That role was not found.';
const DAY_MS = 24 * 60 * 60 * 1000;
const ARRIVAL_DAYS = 14;

const line = (min: number, max: number, message: string) =>
  z
    .string({ message })
    .transform((value) => value.replace(/\s+/g, ' ').trim())
    .pipe(z.string().min(min, message).max(max, message));
const YEARS_PROBLEM = 'Experience is a whole number of years, from 0 to 50.';
const years = z
  .number({ message: YEARS_PROBLEM })
  .int(YEARS_PROBLEM)
  .min(0, YEARS_PROBLEM)
  .max(50, YEARS_PROBLEM)
  .nullable();
/** Whole rupees, whatever the form was typed in. `payProblem` says what is too much. */
const rupees = z.number({ message: 'Enter pay as a number, or leave it empty.' }).nullable();

const PAY_PERIOD_PROBLEM: Record<Engagement, string> = {
  full_time: 'Pay for a full-time role is by the year or the month.',
  contract: 'Pay for a contract is by the month or the day.',
  project: 'Pay for a project is for the whole project or by the day.',
};
const MONTHS_PROBLEM = `A contract is 1 to ${MAX_CONTRACT_MONTHS} months.`;

export const roleInputSchema = z
  .object({
    title: line(3, 200, 'Give the role a title of 3 to 200 characters.'),
    workMode: z.enum(WORK_MODES, { message: 'Choose remote, hybrid or on site.' }),
    /** Where the work is. `superRefine` asks about one that is not known. */
    location: line(0, 200, 'Say where the role is based, for example Bengaluru.'),
    /** The other places it can be done in. */
    morePlaces: z
      .array(line(0, 200, 'Check the places.'))
      .max(MAX_ROLE_PLACES - 1, `A role has at most ${MAX_ROLE_PLACES} places.`)
      .default([]),
    description: z
      .string({ message: 'Describe the role in at least 30 characters.' })
      // Plain text only: line endings made uniform, other control characters dropped.
      .transform((value) =>
        value
          .replace(/\r\n?/g, '\n')

          .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
          .trim(),
      )
      .pipe(
        z
          .string()
          .min(30, 'Describe the role in at least 30 characters.')
          .max(DESCRIPTION_LIMIT, `Keep the description under ${DESCRIPTION_LIMIT} characters.`),
      ),
    skills: z
      .array(line(1, 60, 'Each skill is 1 to 60 characters.'), { message: 'List the skills.' })
      .max(MAX_SKILLS + 20, `List at most ${MAX_SKILLS} skills.`),
    experienceMinYears: years,
    experienceMaxYears: years,
    /** Full time unless the hiring user says otherwise. */
    engagement: z
      .enum(ENGAGEMENTS, { message: 'Choose full time, contract or one-off project.' })
      .default('full_time'),
    contractMonths: z
      .number({ message: MONTHS_PROBLEM })
      .int(MONTHS_PROBLEM)
      .min(1, MONTHS_PROBLEM)
      .max(MAX_CONTRACT_MONTHS, MONTHS_PROBLEM)
      .nullable()
      .default(null),
    /** What the pay below is for. */
    payPeriod: z
      .enum(['year', 'month', 'day', 'project'], { message: 'Choose what the pay is for.' })
      .default('year'),
    payCurrency: z
      .string()
      .refine(isCurrency, 'Choose the currency the pay is in.')
      .default(HOME_CURRENCY),
    /** In whole units of `payCurrency`. The names are from when there were only rupees. */
    payMinInr: rupees,
    payMaxInr: rupees,
    /** They were asked about a top far above the bottom, and it is no slip. */
    isWidePayMeant: z.boolean().default(false),
    applyMethod: z.enum(APPLY_METHODS, { message: 'Choose how candidates apply.' }),
    applyLink: z.string().trim().max(1000).nullable(),
    /** "Let Google list this job". Left out: nothing changes, and a new role is not listed. */
    mayBeListed: z.boolean().optional(),
    /** Asked with the application. Left out: whatever the role asks now stays. */
    questions: questionsSchema.optional(),
  })
  .superRefine((role, context) => {
    const issue = (message: string) => context.addIssue({ code: 'custom', message });
    if (
      role.experienceMinYears !== null &&
      role.experienceMaxYears !== null &&
      role.experienceMinYears > role.experienceMaxYears
    ) {
      issue('The experience range starts higher than it ends.');
    }
    if (role.engagement === 'contract' && role.contractMonths === null) {
      issue('Say how many months the contract is for.');
    }
    if (!PAY_PERIODS_FOR[role.engagement].includes(role.payPeriod)) {
      issue(PAY_PERIOD_PROBLEM[role.engagement]);
    }
    const isRemote = role.workMode === 'remote';
    for (const place of [role.location, ...role.morePlaces.filter(Boolean)]) {
      const wrongPlace = rolePlaceProblem(place, isRemote);
      if (wrongPlace) issue(wrongPlace);
    }
    const wrongPay =
      payProblem(role.payPeriod, role.payMinInr, role.payCurrency) ??
      payProblem(role.payPeriod, role.payMaxInr, role.payCurrency);
    if (wrongPay) issue(wrongPay);
    if (role.payMinInr !== null && role.payMaxInr !== null && role.payMinInr > role.payMaxInr) {
      issue('The pay range starts higher than it ends.');
    }
    const wide = wrongPay ? null : widePay(role.payMinInr, role.payMaxInr);
    if (wide && !role.isWidePayMeant) {
      issue(
        `The top of the pay range is ${wide.times} times the bottom. Confirm that you mean it.`,
      );
    }
    if (role.applyMethod === 'link') {
      if (!role.applyLink) issue('Add the link candidates should apply through.');
      else if (!isPlainHttpsLink(role.applyLink)) {
        issue(
          'The apply link must be a full address that starts with https://, with no name or password before the site.',
        );
      }
    }
    const distinct = new Set(role.skills.map((skill) => skill.toLowerCase()));
    if (distinct.size > MAX_SKILLS) issue(`List at most ${MAX_SKILLS} skills.`);
  });
export type RoleInput = z.input<typeof roleInputSchema>;
interface ParsedRole extends z.output<typeof roleInputSchema> {
  places: { name: string; country: string }[];
}

function parseRole(input: unknown): ParsedRole {
  const parsed = roleInputSchema.safeParse(input);
  if (!parsed.success)
    throw errors.validation(parsed.error.issues[0]?.message ?? 'Check the form.');
  const seen = new Set<string>();
  const skills = parsed.data.skills.filter((skill) => {
    const key = skill.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const places = [parsed.data.location, ...parsed.data.morePlaces].flatMap(
    (place) => readRolePlace(place) ?? [],
  );
  return {
    ...parsed.data,
    places: places.filter(
      ({ name }, index) => places.findIndex((other) => other.name === name) === index,
    ),
    skills,
    applyLink: parsed.data.applyMethod === 'link' ? parsed.data.applyLink : null,
  };
}

function toPosting(
  role: ParsedRole,
  externalId: string,
  companyDomain: string,
  now: Date,
): FeedRole {
  const pay: FeedPay | null =
    role.payMinInr === null && role.payMaxInr === null
      ? null
      : {
          min: role.payMinInr,
          max: role.payMaxInr,
          currency: role.payCurrency,
          interval: role.payPeriod,
        };
  const countries = new Set(role.places.map((place) => place.country));
  return {
    externalId,
    title: role.title,
    locations: role.places.map((place) => place.name),
    // Of several countries, each place is read by its own words.
    countryCode: countries.size === 1 ? role.places[0]!.country : null,
    isRemote: role.workMode === 'remote',
    department: null,
    employmentType: null,
    engagement: role.engagement,
    contractMonths: role.contractMonths,
    descriptionText: composeDescription(role),
    // With "apply through Rolish" there is no outside posting; the company's own site
    // stands in as the place this role comes from.
    applyUrl: role.applyLink ?? `https://${companyDomain}/`,
    postedAt: now,
    updatedAt: now,
    pay,
  };
}

/** Somebody who applies on another site is never shown them. */
const questionsOf = (role: ParsedRole) =>
  role.applyMethod === 'kaam' ? (role.questions ?? []) : [];

const postedValues = (role: ParsedRole) => ({
  workMode: role.workMode,
  location: role.places[0]!.name,
  description: role.description,
  experienceMinYears: role.experienceMinYears,
  experienceMaxYears: role.experienceMaxYears,
  applyMethod: role.applyMethod,
  applyLink: role.applyLink,
  ...(role.mayBeListed === undefined ? {} : { mayBeListed: role.mayBeListed }),
});

async function companyDomainOf(actor: HiringActor): Promise<string> {
  const company = await loadCompanyIdentity(actor.companyId);
  if (!company?.domain) throw errors.conflict('Your company has no domain on record.');
  return company.domain;
}

/**
 * The guard ran when the request began. Ask again inside the change, holding the person's
 * row and the company's roles, so nobody changes a role after they have left and a close
 * cannot slip in between. A company on hold can only close a role.
 */
async function lockForChange(
  tx: DbOrTx,
  actor: HiringActor,
  options: { isClosing?: boolean } = {},
): Promise<void> {
  const standing = await lockActorCompany(tx, actor);
  if (!options.isClosing) assertNotOnHold(standing);
  await lockCompanyRoles(tx, actor.companyId);
}

/** Post a new role for the caller's company. */
export async function postRole(
  actor: HiringActor,
  input: unknown,
  options: { now?: Date } = {},
): Promise<{ roleId: number }> {
  const now = options.now ?? new Date();
  const role = parseRole(input);
  const domain = await companyDomainOf(actor);
  const roleId = await inTransaction(async (tx) => {
    // One at a time per person, so posts made together cannot slip past the limit.
    await lockKey(tx, `hiring-posts:${actor.userId}`);
    await lockForChange(tx, actor);
    const used = await countPostsSince(tx, actor.userId, new Date(now.getTime() - DAY_MS));
    if (used >= ROLE_POSTS_PER_DAY) {
      throw errors.rateLimited(
        `You have posted ${ROLE_POSTS_PER_DAY} roles in the last 24 hours, which is the limit. Try again tomorrow.`,
      );
    }
    const saved = await savePostedRole(
      actor.companyId,
      toPosting(role, `rolish-${randomUUID()}`, domain, now),
      { now, tx },
    );
    await takeOne(tx, { companyId: actor.companyId }, 'role_post', `role:${saved.roleId}`, { now });
    await savePosted(
      tx,
      { roleId: saved.roleId, companyId: actor.companyId, userId: actor.userId },
      postedValues(role),
      role.skills,
      now,
    );
    await saveRoleQuestions(tx, saved.roleId, questionsOf(role), now);
    await recordAudit(
      {
        actorUserId: actor.userId,
        action: 'role.posted',
        subjectType: 'role',
        subjectId: saved.roleId,
      },
      tx,
    );
    return saved.roleId;
  });
  await enqueueUnique(ROLES_CHANGED_JOB);
  return { roleId };
}

/** Change a role the caller's company posted on Rolish. A closed role is reopened first. */
export async function updatePostedRole(
  actor: HiringActor,
  roleId: number,
  input: unknown,
  options: { now?: Date } = {},
): Promise<void> {
  const now = options.now ?? new Date();
  if (!(await getPostedRoleRef(actor.companyId, roleId))) throw errors.notFound(NOT_FOUND);
  const role = parseRole(input);
  const domain = await companyDomainOf(actor);
  // What candidates read and what was typed are saved together or not at all.
  await inTransaction(async (tx) => {
    await lockForChange(tx, actor);
    const ref = await getPostedRoleRef(actor.companyId, roleId, tx);
    if (!ref) throw errors.notFound(NOT_FOUND);
    if (!ref.isOpen) throw errors.conflict('This role is closed. Reopen it to edit it.');
    // The day it was first posted stands.
    const posting = { ...toPosting(role, ref.externalId, domain, now), postedAt: ref.postedAt };
    await savePostedRole(actor.companyId, posting, { now, tx });
    await savePosted(
      tx,
      { roleId, companyId: actor.companyId, userId: actor.userId },
      postedValues(role),
      role.skills,
      now,
    );
    if (role.questions || role.applyMethod === 'link') {
      await saveRoleQuestions(tx, roleId, questionsOf(role), now);
    }
    await recordAudit(
      { actorUserId: actor.userId, action: 'role.edited', subjectType: 'role', subjectId: roleId },
      tx,
    );
  });
  await enqueueUnique(ROLES_CHANGED_JOB);
}

/** Close or reopen a role the caller's company posted on Rolish. */
export async function setRoleOpen(
  actor: HiringActor,
  roleId: number,
  isOpen: boolean,
  options: { now?: Date } = {},
): Promise<void> {
  await inTransaction(async (tx) => {
    await lockForChange(tx, actor, { isClosing: !isOpen });
    const done = await setPostedRoleOpen(actor.companyId, roleId, isOpen, { ...options, tx });
    if (!done) throw errors.notFound(NOT_FOUND);
    await recordAudit(
      {
        actorUserId: actor.userId,
        action: isOpen ? 'role.reopened' : 'role.closed',
        subjectType: 'role',
        subjectId: roleId,
      },
      tx,
    );
  });
  await enqueueUnique(ROLES_CHANGED_JOB);
}

export type RoleSource = 'kaam' | 'feed' | 'sample';

export interface CompanyRoleSummary {
  roleId: number;
  title: string;
  /** rolish: posted here. feed: read from the company's public job board. */
  source: RoleSource;
  isOpen: boolean;
  isEditable: boolean;
  places: string[];
  /** The day candidates are told. Null: the job board gave none. */
  listedAt: Date | null;
  counts: Record<ApplicationStage, number>;
  total: number;
  /** Candidates are shown what it pays. */
  hasPay: boolean;
}

export interface CompanyRoleDetail extends CompanyRoleSummary {
  /** What candidates read. Plain text from outside: show as text only. */
  descriptionText: string;
  /** Null: a job-board posting that does not say. */
  engagement: Engagement | null;
  contractMonths: number | null;
  /** The pay range the company chose to publish, if any. */
  pay: FeedPay | null;
  applyUrl: string;
  /** What was typed when the role was posted on Rolish; null for a job-board role. */
  posted: {
    workMode: WorkMode;
    location: string;
    description: string;
    skills: string[];
    experienceMinYears: number | null;
    experienceMaxYears: number | null;
    applyMethod: ApplyMethod;
    applyLink: string | null;
    mayBeListed: boolean;
    questions: RoleQuestion[];
  } | null;
}

const sourceOf = (provider: string): RoleSource =>
  provider === 'kaam' ? 'kaam' : provider === 'manual' ? 'sample' : 'feed';

type RoleRow = Awaited<ReturnType<typeof loadCompanyRoleRows>>[number];

function summarise(
  row: RoleRow,
  places: Map<number, string[]>,
  counts: Awaited<ReturnType<typeof countApplicationsByStage>>,
): CompanyRoleSummary {
  const byStage = { ...emptyStageCounts(), ...(counts.get(row.roleId) ?? {}) };
  return {
    roleId: row.roleId,
    title: row.title,
    source: sourceOf(row.provider),
    isOpen: row.closedAt === null,
    isEditable: row.provider === 'kaam',
    places: places.get(row.roleId) ?? [],
    listedAt: row.postedAt,
    counts: byStage,
    total: Object.values(byStage).reduce((sum, n) => sum + n, 0),
    hasPay: row.payMin !== null || row.payMax !== null,
  };
}

/** Every role of the caller's company, open ones first, with real counts by stage. */
export async function listCompanyRoles(actor: HiringActor): Promise<CompanyRoleSummary[]> {
  const rows = await loadCompanyRoleRows(actor.companyId);
  const [places, counts] = await Promise.all([
    loadRolePlaces(rows.map((row) => row.roleId)),
    countApplicationsByStage(actor.companyId),
  ]);
  return rows.map((row) => summarise(row, places, counts));
}

/** New applicants on each of the last 14 days, oldest first. Roles without any are not in it. */
export async function listArrivals(
  actor: HiringActor,
  { now = new Date() }: { now?: Date } = {},
): Promise<Map<number, number[]>> {
  return countArrivalsByDay(actor.companyId, ARRIVAL_DAYS, now);
}

/** One role of the caller's company. Null for any other company's role. */
export async function getCompanyRole(
  actor: HiringActor,
  roleId: number,
): Promise<CompanyRoleDetail | null> {
  const [row] = await loadCompanyRoleRows(actor.companyId, roleId);
  if (!row) return null;
  const [places, counts, posted, questions] = await Promise.all([
    loadRolePlaces([roleId]),
    countApplicationsByStage(actor.companyId),
    row.provider === 'kaam' ? loadPosted(actor.companyId, roleId) : null,
    loadRoleQuestions(roleId),
  ]);
  return {
    ...summarise(row, places, counts),
    descriptionText: row.descriptionText,
    engagement: row.engagement,
    contractMonths: row.contractMonths,
    pay:
      row.payCurrency && row.payInterval
        ? { min: row.payMin, max: row.payMax, currency: row.payCurrency, interval: row.payInterval }
        : null,
    applyUrl: row.applyUrl,
    posted: posted && { ...posted, questions },
  };
}

/**
 * For the candidate's role screen: how a role posted on Rolish is applied to, and whose it
 * is. Null for a role that was not posted on Rolish.
 */
export async function getPostedRoleInfo(
  roleId: number,
): Promise<{ applyMethod: ApplyMethod; companyId: number; workMode: WorkMode } | null> {
  return loadApplyMethod(roleId);
}
