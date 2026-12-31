/**
 * Matching: which open roles fit a candidate, and why. Other modules import from here only.
 */
import { z } from 'zod';
import { ENGAGEMENTS } from '@/lib/engagement';
import { errors } from '@/lib/errors';
import { enqueueUnique, isQueuedOrRunning } from '@/lib/jobs/queue';
import {
  COMPANY_SIZE_BANDS,
  FUNDING_STAGES,
  getConfirmedProfile,
  getPreferences,
  INDUSTRIES,
} from '@/modules/profile';
import { getSyncSummary, INDIA_CITIES } from '@/modules/roles';
import {
  loadItemsByRole,
  loadMatch,
  loadMatchedCompanyIds,
  loadMatchedRoles,
  loadFilterFacts,
  loadJobsNamed,
  loadMatchList,
  loadOwnScores,
  loadMatchWithoutPay,
  loadNewFits,
  loadSummary,
  updateMatchState,
  writeOneMatch,
  type MatchedRole,
  type OwnScore,
} from './queries';
import { scoreSharedRoles } from './recompute';
import {
  DEFAULT_FILTERS,
  MATCH_SORTS,
  MATCH_STATES,
  MATCH_VIEWS,
  POSTED_WITHIN_DAYS,
  type FilterFacts,
  type MatchDetail,
  type MatchFilters,
  type MatchList,
  type MatchListItem,
  type MatchReadiness,
  type MatchReason,
  type MatchState,
  type MatchWithoutPay,
} from './types';

/** What kind of work and which level a title names: the same reading the matches use. */
export {
  commonSkillsIn,
  LEVEL_NAMES,
  levelOf,
  namesOf,
  namesSkillUnkept,
  postedPayVerdict,
  readSkills,
  skillsFound,
  roleFamilyOf,
  scoreRole,
  type ScoreInput,
  type SkillReading,
} from './score';
export { isForFreshers, levelFor, readYears, type YearsAsked } from './years';
export {
  evidencePairs,
  postingSections,
  sentences,
  skillsOnOneLine,
  type EvidencePair,
} from './evidence';
export { countFacets, setFilters, type FacetCounts, type SetFilter } from './facets';
export { lockCandidateMatches, topReasons, type OwnScore } from './queries';
export {
  matchAddedRole,
  recomputeMatchesForUser,
  scoreUnsaved,
  type RecomputeResult,
} from './recompute';
export {
  DEFAULT_FILTERS,
  MATCH_SORTS,
  MATCH_STATES,
  MATCH_VIEWS,
  PAGE_SIZE,
  POSTED_WITHIN_DAYS,
} from './types';
export type {
  FilterFacts,
  MatchDetail,
  MatchFilters,
  MatchList,
  MatchListItem,
  MatchReadiness,
  MatchReason,
  MatchSort,
  MatchState,
  MatchView,
  MatchWithoutPay,
} from './types';

/** Job kind. The handler is registered in ./jobs.ts. */
export const RECOMPUTE_USER_JOB = 'matching.recompute_user';
/** Job kind: the optional AI notes, some minutes after the matches changed. */
export const EXPLAIN_USER_JOB = 'matching.explain_user';

/** Ask for a candidate's matches to be worked out again, in the background. */
export async function requestMatchRecompute(userId: number): Promise<void> {
  await enqueueUnique(RECOMPUTE_USER_JOB, { userId });
}

const oneOf = <T extends string>(values: readonly T[]) =>
  z
    .string()
    .refine((value): value is T => (values as readonly string[]).includes(value))
    .nullable()
    .catch(null);

/**
 * Filters arrive from the address bar, so anything may be in them. A value that is not
 * understood falls back to its default instead of failing the page.
 */
const filtersSchema = z.object({
  view: z.enum(MATCH_VIEWS).catch(DEFAULT_FILTERS.view),
  sort: z.enum(MATCH_SORTS).catch(DEFAULT_FILTERS.sort),
  q: z.string().trim().max(80).catch(''),
  city: z.array(oneOf(INDIA_CITIES)),
  remote: z.literal('1').nullable().catch(null),
  work: oneOf(ENGAGEMENTS),
  stage: oneOf(FUNDING_STAGES),
  size: oneOf(COMPANY_SIZE_BANDS),
  industry: oneOf(INDUSTRIES),
  posted: z.coerce
    .number()
    .refine((days) => (POSTED_WITHIN_DAYS as readonly number[]).includes(days))
    .nullable()
    .catch(null),
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
});

/** Read filters from query-string style input: view, sort, q, city, remote, work, stage, size, industry, posted, page. */
export function parseMatchFilters(raw: unknown): MatchFilters {
  const input = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const all = (value: unknown): unknown[] => (Array.isArray(value) ? value : [value]);
  const first = (value: unknown) => all(value)[0];
  const parsed = filtersSchema.parse({
    view: first(input.view),
    sort: first(input.sort),
    q: first(input.q) ?? '',
    city: all(input.city ?? []),
    remote: first(input.remote) ?? null,
    work: first(input.work) ?? null,
    stage: first(input.stage) ?? null,
    size: first(input.size) ?? null,
    industry: first(input.industry) ?? null,
    posted: first(input.posted) ?? null,
    page: first(input.page) ?? 1,
  });
  return {
    view: parsed.view,
    sort: parsed.sort,
    search: parsed.q,
    cities: [...new Set(parsed.city.flatMap((city) => city ?? []))],
    isRemote: parsed.remote === '1',
    engagement: parsed.work,
    fundingStage: parsed.stage,
    companySize: parsed.size,
    industry: parsed.industry,
    postedWithinDays: parsed.posted,
    page: parsed.page,
  };
}

/** What the filters can count over: every role of one view that the search finds. */
export async function listFilterFacts(
  userId: number,
  filters: Pick<MatchFilters, 'view' | 'search'>,
  { leaveOut }: { leaveOut?: number[] } = {},
): Promise<FilterFacts[]> {
  return loadFilterFacts(userId, filters, leaveOut);
}

/**
 * One page of the candidate's own matches. `rawFilters` is untrusted. `leaveOut`: roles that
 * already have a place of their own, such as an application. They are no job to choose any
 * more, so neither the lists nor the counts have them; a search and "Saved" still do.
 */
export async function listMatches(
  userId: number,
  rawFilters: unknown,
  { now = new Date(), leaveOut }: { now?: Date; leaveOut?: number[] } = {},
): Promise<MatchList> {
  return loadMatchList(userId, parseMatchFilters(rawFilters), now, 'own', leaveOut);
}

/** Of the search in the bar: enough to see the one looked for, not a list to read. */
const NAMED_SHOWN = 6;
/** One letter finds half the list and helps nobody. */
const NAMED_SHORTEST = 2;

/**
 * Open jobs with these words in the title or the company's name, for the search in the bar.
 * Only among the caller's own matches; what fits comes before what misses something.
 */
export async function findJobsByName(
  userId: number,
  typed: string,
  { now = new Date() }: { now?: Date } = {},
): Promise<{ roleId: number; title: string; companyName: string; isOutside: boolean }[]> {
  const search = typed.trim().slice(0, 80);
  if (search.length < NAMED_SHORTEST) return [];
  return loadJobsNamed(userId, search, NAMED_SHOWN, now);
}

/** The candidate's own match for a role; null when that role was never scored for them. */
export async function getMatchForRole(userId: number, roleId: number): Promise<MatchDetail | null> {
  return loadMatch(userId, roleId);
}

/** The same, and for any other open job on Rolish the match worked out now, without keeping it. */
export async function getMatchOrScore(userId: number, roleId: number): Promise<MatchDetail | null> {
  const stored = await loadMatch(userId, roleId);
  if (stored) return stored;
  const [scored] = await scoreSharedRoles(userId, [roleId]);
  if (!scored) return null;
  const { score, isOutsidePreferences, reasons } = scored;
  return {
    score,
    isOutsidePreferences,
    reasons,
    aiAdjustment: 0,
    aiNote: null,
    state: 'new',
    computedAt: new Date(),
  };
}

/** The candidate's own score for every job that has one. */
export async function getOwnScores(userId: number): Promise<Map<number, OwnScore>> {
  return loadOwnScores(userId);
}

/** Verdicts worked out now for jobs that `getOwnScores` has none for. Pay is in them: own screens only. */
export async function scoreNow(
  userId: number,
  roleIds: number[],
): Promise<Map<number, { score: number; isOutside: boolean; reasons: MatchReason[] }>> {
  return new Map(
    (await scoreSharedRoles(userId, roleIds)).map((each) => [
      each.roleId,
      { score: each.score, isOutside: each.isOutsidePreferences, reasons: each.reasons },
    ]),
  );
}

/**
 * The same two, for a connected assistant. Nothing they return depends on the candidate's
 * private pay: a role that is outside for pay alone is listed like any other, unmarked.
 */
export async function listMatchesWithoutPay(
  userId: number,
  rawFilters: unknown,
  options: { now?: Date } = {},
): Promise<MatchList> {
  const filters = parseMatchFilters(rawFilters);
  return loadMatchList(userId, filters, options.now ?? new Date(), 'withoutPay');
}

export async function getMatchWithoutPay(
  userId: number,
  roleId: number,
): Promise<MatchWithoutPay | null> {
  return loadMatchWithoutPay(userId, roleId);
}

/** Save, dismiss, or put back ('new') one of the candidate's own matches. */
export async function setMatchState(
  userId: number,
  roleId: number,
  state: unknown,
): Promise<{ previous: MatchState }> {
  const parsed = z.enum(MATCH_STATES).safeParse(state);
  if (!parsed.success) throw errors.validation('Choose save, dismiss or undo.');
  const now = new Date();
  let previous = await updateMatchState(userId, roleId, parsed.data, now);
  if (!previous) {
    // Found in the list of all jobs, where most were never kept with a candidate.
    const [scored] = await scoreSharedRoles(userId, [roleId]);
    if (scored) {
      await writeOneMatch(userId, scored, now);
      previous = await updateMatchState(userId, roleId, parsed.data, now);
    }
  }
  if (!previous) throw errors.notFound('That role is not in your matches.');
  return { previous };
}

/** Whether there is a list to show, and if not, the honest reason. */
export async function getMatchReadiness(userId: number): Promise<MatchReadiness> {
  if (!(await getConfirmedProfile(userId))) return { status: 'no_profile' };
  if (!(await getPreferences(userId)).isSaved) return { status: 'no_preferences' };
  const [summary, sync] = await Promise.all([loadSummary(userId), getSyncSummary()]);
  if (!summary) {
    return sync.openRoles === 0 && !sync.lastSucceededAt
      ? { status: 'no_sync' }
      : { status: 'computing' };
  }
  if (summary.consideredCount === 0 && sync.openRoles === 0 && !sync.lastSucceededAt) {
    return { status: 'no_sync' };
  }
  return {
    status: 'ready',
    computedAt: summary.computedAt,
    consideredCount: summary.consideredCount,
    lastSyncAt: sync.lastSucceededAt,
    isUpdating: await isQueuedOrRunning(RECOMPUTE_USER_JOB, { userId }),
  };
}

/** Companies with an open role this candidate is matched to and has not dismissed. */
export async function listMatchedCompanyIds(userId: number): Promise<number[]> {
  return loadMatchedCompanyIds(userId);
}

/** The roles that fit or were saved, by name: for finding the ones at one company. */
export async function listMatchedRoles(userId: number): Promise<MatchedRole[]> {
  return loadMatchedRoles(userId);
}

/** New roles that fit well, for the morning picks. Best first. */
export async function listNewFits(
  userId: number,
  options: { since: Date; minScore: number; limit: number },
): Promise<MatchListItem[]> {
  return loadNewFits(userId, options);
}

/** The candidate's own matches for these roles: only the ones still open and not put aside. */
export async function listMatchesByRole(
  userId: number,
  roleIds: number[],
): Promise<MatchListItem[]> {
  return loadItemsByRole(userId, roleIds);
}
