/**
 * All open jobs: one searchable list of everything Rolish has read, the searches a candidate
 * keeps, the companies they follow, and the email about what is new. Fixed rules, no AI. Other
 * modules and routes import from here only; `filters.ts` is also safe in the browser.
 */
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { errors } from '@/lib/errors';
import { LEVEL_NAMES, getOwnScores } from '@/modules/matching';
import { getCatalogue, plainWords, type CatalogueJob } from './catalogue';
import { filtersOn, fromQuery, searchOf, type JobFilters } from './filters';
import { newSince } from './mail';
import { jobsNamed, NOBODY, searchAll, suggest, type Suggestion, type Viewer } from './search';
import {
  deleteFollow,
  deleteSearch,
  EMAIL_EVERY,
  insertFollow,
  insertSearch,
  loadByStopToken,
  loadFollows,
  loadMailSettings,
  loadSearches,
  markFollowsSeen,
  markLooked,
  MOST_SEARCHES,
  saveMailSettings,
  turnOffByToken,
  updateSearch,
  type EmailEvery,
} from './store';

export { getCatalogue, WEEKS_KEPT, type Catalogue, type CatalogueJob } from './catalogue';
export { readNewPostings } from './facts';
export { placeOf } from './mail';
export {
  NOBODY,
  PAGE_JOBS,
  payOrder,
  placeInWords,
  plainTitle,
  searchAll,
  withKnownPlaces,
  type Counts,
  type SearchResult,
  type Suggestion,
  type Viewer,
} from './search';
export { filterOwnList, type OwnList } from './own-list';
export { EMAIL_EVERY, type EmailEvery } from './store';

export const READ_POSTINGS_JOB = 'job_search.read_postings';
export const JOB_MAIL_JOB = 'job_search.mail';

const STOP_TOKEN = /^[\w-]{43}$/;
const querySchema = z.string().max(2000, 'Too many choices to keep. Take some out.');
const newToken = () => randomBytes(32).toString('base64url');

export async function getViewer(userId: number): Promise<Viewer> {
  const [scores, follows] = await Promise.all([getOwnScores(userId), loadFollows(userId)]);
  return { scores, followed: new Set(follows.map((follow) => follow.companyId)) };
}

export async function suggestJobs(typed: unknown): Promise<Suggestion[]> {
  const words = z.string().max(100).safeParse(typed);
  return words.success ? suggest((await getCatalogue()).open, words.data) : [];
}

/** Open jobs named by these words, for somebody who says which one they mean. */
export async function findJobsNamed(typed: string, most: number): Promise<CatalogueJob[]> {
  if (plainWords(typed).trim().length < 3) return [];
  return jobsNamed((await getCatalogue()).open, typed, most);
}

/** What a search would show, for the numbers in the filters before they are applied. */
export async function countJobs(userId: number, query: unknown) {
  const asked = z.string().max(16_000).safeParse(query);
  if (!asked.success) throw errors.validation('Check the filters, and try again.');
  const now = new Date();
  const [catalogue, viewer] = await Promise.all([getCatalogue(now), getViewer(userId)]);
  const { total, counts } = await searchAll(catalogue, fromQuery(asked.data), viewer, now);
  return { total, counts };
}

// --- kept searches ------------------------------------------------------------------------

export interface KeptSearch {
  id: number;
  name: string;
  /** "?q=…", as the address holds it. */
  query: string;
  email: EmailEvery;
  isPaused: boolean;
  /** Jobs that came since they last opened it. */
  newCount: number;
  total: number;
  lastLookedAt: Date;
}

/** The candidate's searches, each with how many jobs it finds and how many are new to them. */
export async function listSearches(
  userId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<KeptSearch[]> {
  const stored = await loadSearches(userId);
  if (stored.length === 0) return [];
  const [catalogue, follows] = await Promise.all([getCatalogue(now), loadFollows(userId)]);
  const viewer: Viewer = { ...NOBODY, followed: new Set(follows.map((each) => each.companyId)) };
  return Promise.all(
    stored.map(async ({ id, name, query, email, isPaused, lastLookedAt }) => {
      const { jobs } = await searchAll(catalogue, fromQuery(query), viewer, now);
      return {
        id,
        name,
        query,
        email,
        isPaused,
        lastLookedAt,
        total: jobs.length,
        newCount: isPaused ? 0 : newSince(jobs, lastLookedAt).length,
      };
    }),
  );
}

const nameSchema = z.string().trim().min(1, 'Give the search a name.').max(80);
const emailSchema = z.enum(EMAIL_EVERY);
const idSchema = z.number().int().positive().max(2_147_483_647);
const text = (value: string) => value.replace(/[\s\u0000-\u001f\u007f]+/g, ' ');

export async function saveSearch(
  userId: number,
  raw: { name: unknown; query: unknown; email: unknown },
  { now = new Date() }: { now?: Date } = {},
): Promise<{ id: number }> {
  const parsed = z
    .object({ name: nameSchema, query: querySchema, email: emailSchema })
    .safeParse(raw);
  if (!parsed.success)
    throw errors.validation(parsed.error.issues[0]?.message ?? 'Give the search a name.');
  // Read and written again, so that only what a filter can hold is ever kept.
  const query = searchOf(fromQuery(parsed.data.query));
  if (!query) throw errors.validation('Type some words or choose a filter first.');
  const { email } = parsed.data;
  if (email !== 'off') await saveMailSettings(userId, newToken(), now);
  const id = await insertSearch({ userId, name: text(parsed.data.name), query, email }, now);
  if (id === null)
    throw errors.conflict(`You keep ${MOST_SEARCHES} searches already. Delete one first.`);
  return { id };
}

export async function changeSearch(
  userId: number,
  id: unknown,
  raw: { name?: unknown; query?: unknown; email?: unknown; isPaused?: unknown },
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  const parsed = z
    .object({
      name: nameSchema.optional(),
      query: querySchema.optional(),
      email: emailSchema.optional(),
      isPaused: z.boolean().optional(),
    })
    .safeParse(raw);
  const known = idSchema.safeParse(id);
  if (!parsed.success)
    throw errors.validation(parsed.error.issues[0]?.message ?? 'This cannot be saved.');
  const { name, query, email, isPaused } = parsed.data;
  if (email && email !== 'off') await saveMailSettings(userId, newToken(), now);
  const change = {
    ...(name === undefined ? {} : { name: text(name) }),
    ...(query === undefined ? {} : { query: searchOf(fromQuery(query)) }),
    ...(email === undefined ? {} : { email }),
    ...(isPaused === undefined ? {} : { isPaused }),
  };
  if (change.query === '') throw errors.validation('Type some words or choose a filter first.');
  if (!known.success || !(await updateSearch(userId, known.data, change, now)))
    throw errors.notFound('That search is not there any more.');
}

export async function removeSearch(userId: number, id: unknown): Promise<void> {
  const known = idSchema.safeParse(id);
  if (!known.success || !(await deleteSearch(userId, known.data)))
    throw errors.notFound('That search is not there any more.');
}

/** They have the list in front of them now: what is in it is no longer new. */
export async function lookedAtSearch(
  userId: number,
  id: unknown,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  const known = idSchema.safeParse(id);
  if (known.success) await markLooked(userId, known.data, now);
}

/** "Product in Pune, 3 to 5 years": what a search is about, for a name to start from. */
export function describeSearch(filters: JobFilters, companyName: (id: string) => string): string {
  const words = filtersOn(filters, {
    company: companyName,
    level: (level) => LEVEL_NAMES[Number(level)] ?? level,
  }).map((each) => each.label.replace(/[“”]/g, ''));
  const name = words.slice(0, 4).join(', ') || 'All open jobs';
  return name.length > 80 ? `${name.slice(0, 79)}…` : name;
}

// --- companies they follow ----------------------------------------------------------------

export async function listFollowedIds(userId: number): Promise<number[]> {
  return (await loadFollows(userId)).map((follow) => follow.companyId);
}

export async function followCompany(
  userId: number,
  companyId: unknown,
  isOn: unknown,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  const id = idSchema.safeParse(companyId);
  if (!id.success || typeof isOn !== 'boolean') throw errors.notFound('No such company.');
  if (!isOn) return deleteFollow(userId, id.data);
  if (!(await insertFollow(userId, id.data, now)))
    throw errors.conflict('This company cannot be followed now.');
}

/** Jobs that came to companies they follow and that they have not seen there. Newest first. */
export async function listNewAtFollowed(
  userId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<CatalogueJob[]> {
  const follows = await loadFollows(userId);
  if (follows.length === 0) return [];
  const seen = new Map(follows.map((follow) => [follow.companyId, follow.seenAt.getTime()]));
  return (await getCatalogue(now)).open
    .filter((job) => job.firstSeenAt > (seen.get(job.companyId) ?? Infinity))
    .sort((a, b) => b.firstSeenAt - a.firstSeenAt);
}

/** Those they follow with jobs open now: the ones with something new first, then by name. */
export async function listFollowedCompanies(
  userId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<{ id: number; name: string; newCount: number; total: number }[]> {
  const follows = await loadFollows(userId);
  if (follows.length === 0) return [];
  const seen = new Map(follows.map((follow) => [follow.companyId, follow.seenAt.getTime()]));
  const found = new Map<number, { id: number; name: string; newCount: number; total: number }>();
  for (const job of (await getCatalogue(now)).open) {
    const seenAt = seen.get(job.companyId);
    if (seenAt === undefined) continue;
    const one = found.get(job.companyId) ?? {
      id: job.companyId,
      name: job.companyName,
      newCount: 0,
      total: 0,
    };
    one.total += 1;
    if (job.firstSeenAt > seenAt) one.newCount += 1;
    found.set(job.companyId, one);
  }
  return [...found.values()].sort(
    (a, b) => Number(b.newCount > 0) - Number(a.newCount > 0) || a.name.localeCompare(b.name),
  );
}

export async function sawFollowed(
  userId: number,
  companyId: unknown = null,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  const id = companyId === null ? null : idSchema.safeParse(companyId).data;
  if (id !== undefined) await markFollowsSeen(userId, id, now);
}

export async function getFollowEmail(userId: number): Promise<EmailEvery> {
  return (await loadMailSettings(userId))?.followEmail ?? 'off';
}

export async function setFollowEmail(
  userId: number,
  every: unknown,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  const parsed = emailSchema.safeParse(every);
  if (!parsed.success) throw errors.validation('Choose off, daily or weekly.');
  await saveMailSettings(userId, newToken(), now, parsed.data);
}

/** What the link in an email leads to. Opening it changes nothing: mail scanners open links. */
export async function readStopLink(token: string): Promise<'on' | 'off' | 'dead'> {
  const found = STOP_TOKEN.test(token) ? await loadByStopToken(token) : null;
  if (!found) return 'dead';
  return found.isOn ? 'on' : 'off';
}

/** The button there: every email about searches and followed companies is off. */
export async function stopByLink(
  token: string,
  { now = new Date() }: { now?: Date } = {},
): Promise<boolean> {
  return STOP_TOKEN.test(token) && (await turnOffByToken(token, now));
}
