import { z } from 'zod';
import { errors, isAppError } from '@/lib/errors';
import { indiaDate } from '@/lib/india-time';
import { sqlPool } from '@/lib/db/tx';
import { readInput, typedText } from '@/lib/typed-text';
import { getCatalogue, plainTitle } from '@/modules/job-search';
import { getMatchForRole, listMatchesByRole, setMatchState } from '@/modules/matching';
import { isSameCompany } from '@/modules/network';
import { markApplied, undoApplied } from '@/modules/outreach';
import { getAppliedForRoles } from '@/modules/pitch';
import { addJob } from '@/modules/reach';
import {
  closeAddedRole,
  getRole,
  indiaCityOf,
  INDIA_CITIES,
  listAddedRoles,
  listApplyPlaces,
  ROLISH_PROVIDER,
} from '@/modules/roles';
import { saveJobSource } from '@/modules/saved-jobs';
import { bareText, isBareText } from './bare';
import { settleTask } from './lease';
import { linkOnSite } from './mail/links';
import { MOST_JOBS, readSiteMail, type MailJob, type MailRead } from './mail/read';
import { MAIL_CHARS } from './mail/text';
import {
  closeReceipt,
  countFinds,
  loadFinds,
  loadReadyMarks,
  loadSites,
  moveFinds,
  putFind,
  putReceipt,
  putSite,
  type Find,
} from './queries';
import { siteOf, type JobSiteKind } from './sites';
import { FINDS_PER_DAY } from './types';

/**
 * Jobs that a job site's own email brought. What comes in was written by somebody else, whether
 * it was pasted or read: every job is checked here again before it is kept, and of the email
 * itself nothing is kept.
 */

const line = (max: number, what: string) =>
  typedText(max, what).transform((text) => text.replace(/\s+/g, ' '));
const jobSchema = z.object({
  title: line(200, 'the job title').pipe(z.string().min(2, 'Add the job title.')),
  company: line(120, 'the company').pipe(z.string().min(2, 'Add the company.')),
  place: line(200, 'the place').default(''),
  url: z.string().max(1000).nullable().default(null),
});
const siteSchema = z
  .string()
  .max(100)
  .transform((key, context) => {
    const site = siteOf(key);
    if (site) return site;
    context.addIssue({ code: 'custom', message: 'Choose the job site.' });
    return z.NEVER;
  });
const keepSchema = z.object({
  site: siteSchema,
  jobs: z
    .array(jobSchema)
    .min(1, 'Choose a job.')
    .max(MOST_JOBS, `Add at most ${MOST_JOBS} jobs at once.`),
});
const pasteSchema = z.object({
  text: typedText(MAIL_CHARS, 'the email').pipe(z.string().min(1, 'Paste the email first.')),
  site: z.string().max(100).nullable().default(null),
});

/** What a pasted email holds, to look at. Nothing is kept. */
export function readPastedMail(input: unknown): MailRead {
  const { text, site } = readInput(pasteSchema, input);
  return readSiteMail(text, site);
}

/** The address when it is one on that site, and nothing else. */
const safeUrl = (job: MailJob, site: JobSiteKind) =>
  job.url ? (linkOnSite(job.url, site)?.url ?? null) : null;

const cityOf = (place: string) => indiaCityOf(place);
const sameTitle = (one: string, other: string) =>
  plainTitle(one).toLowerCase() === plainTitle(other).toLowerCase();

/** The same opening where Rolish already has it, from the company's own list. */
async function findOpening(job: MailJob, now: Date): Promise<number | null> {
  const city = cityOf(job.place);
  const found = (await getCatalogue(now)).open.filter(
    (one) =>
      one.provider !== ROLISH_PROVIDER &&
      sameTitle(one.title, job.title) &&
      isSameCompany(one.companyName, job.company) &&
      (city === null || one.cities.length === 0 || one.cities.includes(city)),
  );
  // Two that could both be it are not told apart by a title: then it is neither.
  return found.length === 1 ? found[0]!.id : null;
}

/** On their list, unless they took it off: that is theirs to undo. */
async function isOnList(userId: number, roleId: number): Promise<boolean> {
  const match = await getMatchForRole(userId, roleId);
  if (match) return match.state !== 'dismissed';
  await setMatchState(userId, roleId, 'new');
  return true;
}

async function keepOne(
  userId: number,
  site: JobSiteKind,
  job: MailJob,
  known: Find[],
  now: Date,
): Promise<{ roleId: number; isNew: boolean } | null> {
  const url = safeUrl(job, site);
  const same = known.find((find) => find.site === site.key && url !== null && find.url === url);
  if (same) return { roleId: same.roleId, isNew: false };

  const shared = await findOpening(job, now);
  if (shared !== null) {
    try {
      if (!(await isOnList(userId, shared))) return null;
      const isNew = !known.some((find) => find.roleId === shared);
      await putFind(userId, { roleId: shared, site: site.key, url, foundAt: now });
      return { roleId: shared, isNew };
    } catch (error) {
      // Without a profile nothing can be scored. The job is then kept as one of their own.
      if (!isAppError(error)) throw error;
    }
  }
  const mine = (
    await listMatchesByRole(
      userId,
      (await listAddedRoles(userId)).map(({ id }) => id),
    )
  ).find((one) => sameTitle(one.title, job.title) && isSameCompany(one.companyName, job.company));
  if (mine) {
    await putFind(userId, { roleId: mine.roleId, site: site.key, url, foundAt: now });
    return { roleId: mine.roleId, isNew: false };
  }
  const added = await addJob(
    userId,
    {
      title: job.title,
      company: job.company,
      places: INDIA_CITIES.some((city) => cityOf(job.place) === city)
        ? cityOf(job.place)
        : job.place,
      workMode: /\b(?:remote|work from home|wfh)\b/i.test(job.place) ? 'remote' : 'unstated',
      description: bareText(site, indiaDate(now)),
      link: url ?? '',
    },
    { now },
  );
  // A job somebody adds by hand counts as saved. The site chose this one, not the person.
  if (added.isNew) await setMatchState(userId, added.roleId, 'new');
  await saveJobSource(
    userId,
    added.roleId,
    { site: site.name, url, isPost: false, howToApply: '' },
    { now },
  );
  await putFind(userId, { roleId: added.roleId, site: site.key, url, foundAt: now });
  return added;
}

const DAY_MS = 24 * 3_600_000;
const KEPT_DAYS = 30;

/** Jobs from old emails that nobody touched make room for new ones. */
async function clearOldFinds(userId: number, finds: Find[], now: Date): Promise<void> {
  const old = finds.filter((find) => now.getTime() - find.foundAt.getTime() > KEPT_DAYS * DAY_MS);
  if (old.length === 0) return;
  const ids = [...new Set(old.map((find) => find.roleId))];
  const [places, ready, applied] = await Promise.all([
    listApplyPlaces(userId, ids),
    loadReadyMarks(userId),
    getAppliedForRoles(userId, ids),
  ]);
  const inUse = new Set(ready.map(({ roleId }) => roleId));
  for (const { roleId, isOwn, opening } of places) {
    if (!isOwn || !isBareText(opening) || inUse.has(roleId) || applied.has(roleId)) continue;
    if ((await getMatchForRole(userId, roleId))?.state === 'saved') continue;
    await closeAddedRole(userId, roleId, now);
  }
}

export interface Kept {
  added: number;
  /** Already on the list, or taken off it by the person. */
  known: number;
}

export async function keepMailJobs(
  userId: number,
  input: unknown,
  { now = new Date() }: { now?: Date } = {},
): Promise<Kept> {
  const { site, jobs } = readInput(keepSchema, input);
  const known = await loadFinds(userId);
  await clearOldFinds(userId, known, now);
  const today = await countFinds(sqlPool(), userId, new Date(now.getTime() - DAY_MS));
  if (today + jobs.length > FINDS_PER_DAY) {
    throw errors.rateLimited(
      `Job emails can add ${FINDS_PER_DAY} jobs a day. Add the rest tomorrow.`,
    );
  }
  if (!(await loadSites(userId)).some((one) => one.site === site.key)) {
    await putSite(userId, { site: site.key, profileUrl: null });
  }
  let added = 0;
  // One after the other: each looks for the ones before it.
  for (const job of jobs) {
    const kept = await keepOne(userId, site, job, known, now);
    if (!kept) continue;
    if (kept.isNew) added += 1;
    known.push({
      roleId: kept.roleId,
      site: site.key,
      url: safeUrl(job, site),
      foundAt: now,
    });
  }
  return { added, known: jobs.length - added };
}

const receivedSchema = z.object({ site: siteSchema, job: jobSchema });

/**
 * A site says that it has an application. The job is marked as applied on that site, the way a
 * person would do it by hand, and can be taken back. The same email twice does nothing.
 */
export async function takeReceipt(
  userId: number,
  input: unknown,
  { now = new Date() }: { now?: Date } = {},
): Promise<{ roleId: number; pitchId: number | null; isNew: boolean }> {
  const { site, job } = readInput(receivedSchema, input);
  const known = await loadFinds(userId);
  const kept = await keepOne(userId, site, job, known, now);
  if (!kept) return { roleId: 0, pitchId: null, isNew: false };
  const { roleId } = kept;
  const already = (await getAppliedForRoles(userId, [roleId])).get(roleId);
  if (already) return { roleId, pitchId: already.pitchId, isNew: false };
  const on = indiaDate(now);
  if (!(await putReceipt(userId, { roleId, site: site.key, receivedOn: on }))) {
    return { roleId, pitchId: null, isNew: false };
  }
  const role = (await listApplyPlaces(userId, [roleId]))[0];
  if (!role) throw errors.notFound('That job was not found.');
  const { pitchId } = await markApplied(
    userId,
    { id: roleId, companyId: role.companyId },
    { on, site: site.name },
    { now },
  );
  await settleTask(userId, roleId, 'applied', `${site.name} sent an email about it.`, now);
  return { roleId, pitchId, isNew: true };
}

export async function undoReceipt(
  userId: number,
  roleId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  const applied = (await getAppliedForRoles(userId, [roleId])).get(roleId);
  if (applied) await undoApplied(userId, applied.pitchId, { now });
  await closeReceipt(userId, roleId, now);
  await settleTask(userId, roleId, 'stopped', null, now);
}
/** They looked, and it is right. */
export async function confirmReceipt(userId: number, roleId: number): Promise<void> {
  await closeReceipt(userId, roleId, new Date());
}

/** The post of a job that came with a title only, pasted by the person. */
export async function addPost(
  userId: number,
  roleId: number,
  input: unknown,
  { now = new Date() }: { now?: Date } = {},
): Promise<{ roleId: number }> {
  const text = readInput(typedText(20_000, 'the job post'), input);
  const role = await getRole(roleId, userId);
  if (!role || role.provider !== 'added') throw errors.notFound('That job was not found.');
  const made = await addJob(
    userId,
    {
      title: role.title,
      company: role.companyName,
      places: role.locations.map(({ name }) => name).join('; '),
      workMode: role.isRemote ? 'remote' : 'unstated',
      description: text,
      link: role.applyUrl,
    },
    { now },
  );
  if (made.roleId !== roleId) {
    await moveFinds(userId, roleId, made.roleId);
    await closeAddedRole(userId, roleId, now);
  }
  return { roleId: made.roleId };
}
