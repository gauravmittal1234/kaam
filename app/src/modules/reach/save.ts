import { createHash } from 'node:crypto';
import { z } from 'zod';
import { recordAudit } from '@/lib/audit';
import { getDb } from '@/lib/db';
import { errors } from '@/lib/errors';
import { readInput, typedText } from '@/lib/typed-text';
import { isPlainHttpsLink } from '@/lib/web-link';
import { findCompanyToWriteTo, savePrivateCompany } from '@/modules/companies';
import { isPersonalOrDisposable, registrableDomain } from '@/modules/hiring';
import {
  getMatchForRole,
  lockCandidateMatches,
  matchAddedRole,
  scoreUnsaved,
  type MatchReason,
} from '@/modules/matching';
import { getAppliedForRoles, getPitchIdsForRoles } from '@/modules/pitch';
import {
  closeAddedRole,
  countAddedRoles,
  findAddedRole,
  findSharedRole,
  listAddedRoles,
  matchableUnsaved,
  savePrivateRole,
} from '@/modules/roles';
import type { FeedRole } from '@/ports/job-feed';
import { isJobSite, readLink } from './link';
import { readPay, splitPlaces, withBullets } from './text';
import {
  JOB_TYPES,
  MAX_ADDED_JOBS,
  MIN_POSTING_CHARS,
  POSTING_CHARS,
  WORK_MODES,
  type JobType,
  type WorkMode,
} from './types';

/** One line that a person typed. */
const oneLine = (max: number, what: string) =>
  typedText(max, what).transform((text) => text.replace(/\s+/g, ' '));

/**
 * A company's own website as a domain: "https://www.tidewater.example/about" is
 * "tidewater.example". Refuses what is no public site, and sites that carry others' jobs.
 */
export function websiteDomainOf(text: string): string {
  const link = readLink(text);
  const domain =
    link.kind === 'invalid' || link.kind === 'chat'
      ? null
      : registrableDomain(new URL(link.url).hostname);
  if (!domain) throw errors.validation('That is not a public website. Check the address.');
  if (isJobSite(domain) || isPersonalOrDisposable(domain)) {
    throw errors.validation(
      `${domain} is not the company’s own website. Add the company’s own, or leave it empty.`,
    );
  }
  return domain;
}

const jobSchema = z.object({
  title: oneLine(200, 'the job title').pipe(z.string().min(2, 'Add the job title.')),
  company: oneLine(120, 'the company name').pipe(z.string().min(2, 'Add the company name.')),
  website: oneLine(300, 'the website').default(''),
  places: oneLine(400, 'the place').default(''),
  workMode: z.enum(Object.keys(WORK_MODES) as [WorkMode, ...WorkMode[]]).default('unstated'),
  jobType: z.enum(Object.keys(JOB_TYPES) as [JobType, ...JobType[]]).default('unstated'),
  pay: oneLine(80, 'the pay').default(''),
  description: typedText(POSTING_CHARS, 'the job post').pipe(
    z.string().min(MIN_POSTING_CHARS, 'Add what the post says about the work.'),
  ),
  link: oneLine(1000, 'the link').default(''),
});

const hash = (...parts: string[]) =>
  createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 32);

/** A job as somebody typed or corrected it, checked. Every problem is said in words. */
function readJobInput(input: unknown) {
  const typed = readInput(jobSchema, input);
  const job = { ...typed, description: withBullets(typed.description) };
  const pay = job.pay ? readPay(job.pay) : null;
  if (job.pay && !pay) {
    throw errors.validation(
      'We could not read the pay. Write it like “18 to 25 LPA” or “₹40,000 a month”, or leave it empty.',
    );
  }
  const domain = job.website ? websiteDomainOf(job.website) : null;
  let link = '';
  if (job.link) {
    const read = readLink(job.link);
    if (read.kind === 'invalid' || read.kind === 'chat' || !isPlainHttpsLink(read.url)) {
      throw errors.validation('Check the link to the job, or leave it empty.');
    }
    link = read.url;
  }
  return { job, pay, domain, link };
}
type CheckedJob = ReturnType<typeof readJobInput>;

const feedRoleOf = ({ job, pay, link }: CheckedJob, companyId: number): FeedRole => ({
  externalId: hash(String(companyId), job.title.toLowerCase(), link || job.description),
  title: job.title,
  locations: splitPlaces(job.places),
  countryCode: null,
  isRemote: job.workMode === 'unstated' ? null : job.workMode === 'remote',
  department: null,
  employmentType: job.jobType === 'unstated' ? null : JOB_TYPES[job.jobType],
  descriptionText: job.description,
  applyUrl: link,
  postedAt: null,
  updatedAt: null,
  pay,
});

/**
 * How a job would fit before it is saved, and the company on Rolish it is at, if it is here.
 * The same checks and rules as saving, and nothing is kept.
 */
export async function weighJob(
  userId: number,
  input: unknown,
): Promise<{
  match: { score: number; isOutsidePreferences: boolean; reasons: MatchReason[] } | null;
  companyId: number | null;
}> {
  const checked = readJobInput(input);
  const company = await findCompanyToWriteTo({
    name: checked.job.company,
    domain: checked.domain,
  });
  const role = matchableUnsaved(feedRoleOf(checked, company?.id ?? 0), company?.id ?? 0);
  return { match: await scoreUnsaved(userId, role), companyId: company?.id ?? null };
}

/**
 * Keep a job the candidate added, as they corrected it, and match it at once. The same job
 * again brings the first one up to date instead of making a second.
 */
export async function addJob(
  userId: number,
  input: unknown,
  options: { now?: Date } = {},
): Promise<{ roleId: number; isNew: boolean }> {
  const checked = readJobInput(input);
  const { job, domain, link } = checked;
  const now = options.now ?? new Date();
  if (link) {
    const shared = await findSharedRole({ applyUrl: link });
    if (shared !== null && (await getMatchForRole(userId, shared))) {
      return { roleId: shared, isNew: false };
    }
  }
  const company = await findCompanyToWriteTo({ name: job.company, domain });

  return getDb().transaction(async (tx) => {
    await lockCandidateMatches(tx, userId);
    const companyId =
      company?.id ??
      (await savePrivateCompany(tx, { ownerUserId: userId, name: job.company, domain, now }));
    const same = await findAddedRole(tx, userId, {
      companyId,
      title: job.title,
      applyUrl: link,
      descriptionText: job.description,
    });
    if (!same && (await countAddedRoles(tx, userId)) >= MAX_ADDED_JOBS) {
      throw errors.conflict(
        `You have added ${MAX_ADDED_JOBS} jobs, which is the most we keep. Remove one first.`,
      );
    }
    const { roleId, created } = await savePrivateRole(tx, {
      ownerUserId: userId,
      companyId,
      provider: 'added',
      now,
      sameAs: same,
      role: feedRoleOf(checked, companyId),
    });
    const role = (await listAddedRoles(userId, tx)).find((item) => item.id === roleId);
    if (!role) throw errors.internal('The added job was not stored.');
    await matchAddedRole(tx, userId, role, now);
    if (created) {
      await recordAudit(
        { actorUserId: userId, action: 'job.added', subjectType: 'role', subjectId: roleId },
        tx,
      );
    }
    return { roleId, isNew: created };
  });
}

/** Take a job the candidate added off their list. Adding it again brings it back. */
export async function removeJob(userId: number, roleId: number): Promise<void> {
  if ((await getPitchIdsForRoles(userId, [roleId])).size > 0) {
    throw errors.conflict('You have a pitch for this job, so it stays on your list.');
  }
  if ((await getAppliedForRoles(userId, [roleId])).size > 0) {
    throw errors.conflict('You applied for this job, so it stays on your list.');
  }
  if (!(await closeAddedRole(userId, roleId, new Date()))) {
    throw errors.notFound('That job was not found.');
  }
}
