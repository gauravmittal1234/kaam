import type { Engagement, WorkMode } from '@/lib/engagement';
import { and, eq, lt, ne, sql, type SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { getDb, type DbOrTx } from '@/lib/db';
import { remember } from '@/lib/remember';
import { abroadOf } from '@/modules/roles';
import { companyIsReviewedSql, companyMayBeWrittenToSql } from '@/modules/companies';
import { candidateMatchSummaries, roleMatches } from './schema';
import {
  MATCH_NOTES_PER_DAY,
  matchReasonsSchema,
  OLD_POSTING_DAYS,
  PAGE_SIZE,
  SCORE_WHEN_FAR,
  SCORE_WITH_GAP,
  type MatchDetail,
  type MatchFilters,
  type MatchList,
  type MatchListItem,
  type MatchReason,
  type MatchState,
  type MatchView,
  type MatchWithoutPay,
} from './types';

/**
 * All database access for matches. Every read and write is keyed by the candidate's own
 * user id: there is no way to reach another person's matches through this file.
 */

export interface ComputedMatch {
  roleId: number;
  score: number;
  isOutsidePreferences: boolean;
  reasons: MatchReason[];
  scoreWithoutPay: number;
  isOutsideWithoutPay: boolean;
  /** Changes with the posting, the reasons or the candidate's headline: an AI note is then stale. */
  aiKey: string;
}

/**
 * `scoreCeiling`, in SQL. The AI's nudge may not pass it, and it is applied again when a
 * score is read: rows stored before the ceiling existed show it at once, and the next
 * recompute stores it.
 */
const CEILING = (reasons: SQL | typeof roleMatches.reasons): SQL =>
  sql`(CASE WHEN ${reasons} @> '[{"isFar":true}]'::jsonb THEN ${sql.raw(String(SCORE_WHEN_FAR))}
    WHEN ${reasons} @> '[{"kind":"gap"}]'::jsonb THEN ${sql.raw(String(SCORE_WITH_GAP))} ELSE 100 END)`;
const capped = (score: SQL | AnyPgColumn, reasons: SQL | typeof roleMatches.reasons): SQL<number> =>
  sql<number>`LEAST(${score}, ${CEILING(reasons)})`;

/** One recompute at a time for a candidate. Held until the transaction ends. */
export async function lockCandidateMatches(tx: DbOrTx, userId: number): Promise<void> {
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtextextended(${`matching:candidate:${userId}`}, 0))`,
  );
}

/**
 * What a candidate was last scored by, and when. While it is the same, only jobs that are new
 * or changed since are scored.
 */
export interface LastScoring {
  /** A mark of the rules and of what the candidate said. Nothing can be read from it. */
  by: string;
  at: Date;
  /** When every job was scored, not only the changed ones. */
  allAt: Date;
}

export async function loadLastScoring(userId: number): Promise<LastScoring | null> {
  const [row] = await getDb()
    .select({
      by: candidateMatchSummaries.scoredBy,
      at: candidateMatchSummaries.scoredAt,
      allAt: candidateMatchSummaries.allScoredAt,
    })
    .from(candidateMatchSummaries)
    .where(eq(candidateMatchSummaries.userId, userId))
    .limit(1);
  return row?.by && row.at && row.allAt ? { by: row.by, at: row.at, allAt: row.allAt } : null;
}

/**
 * Write one recompute's results. Saved and dismissed are never touched. An AI note is
 * kept only while the match it describes is unchanged.
 *
 * A match that came out the same as it is stored is not written at all, and a role that
 * is no longer considered has its one row marked: a recompute costs writes in proportion
 * to what changed, not to how many roles there are.
 */
export async function writeMatches(
  tx: DbOrTx,
  userId: number,
  matches: ComputedMatch[],
  now: Date,
  /** Jobs whose stored match still stands. */
  same: number[] = [],
  scoring: LastScoring | null = null,
): Promise<void> {
  await insertMatches(tx, userId, matches, now);
  // Roles this recompute did not consider: no longer the candidate's current matches.
  const considered = [...same, ...matches.map((match) => match.roleId)];
  await tx
    .update(roleMatches)
    .set({ isCurrent: false, updatedAt: now })
    .where(
      and(
        eq(roleMatches.userId, userId),
        eq(roleMatches.isCurrent, true),
        considered.length > 0
          ? sql`${roleMatches.roleId} <> ALL(${sql.param(considered)}::int[])`
          : undefined,
      ),
    );
  // One that was not considered for a month, and that they did nothing with, is of no more use.
  await tx
    .delete(roleMatches)
    .where(
      and(
        eq(roleMatches.userId, userId),
        eq(roleMatches.isCurrent, false),
        eq(roleMatches.state, 'new'),
        lt(roleMatches.updatedAt, new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)),
      ),
    );
  const summary = {
    computedAt: now,
    consideredCount: considered.length,
    scoredBy: scoring?.by ?? null,
    scoredAt: scoring?.at ?? null,
    allScoredAt: scoring?.allAt ?? null,
    updatedAt: now,
  };
  await tx
    .insert(candidateMatchSummaries)
    .values({ userId, ...summary })
    .onConflictDoUpdate({ target: candidateMatchSummaries.userId, set: summary });
}

/** Of these jobs, the ones with a current match and nothing new since: posting, places, company. */
export async function loadUnchanged(
  userId: number,
  roleIds: number[],
  since: Date,
): Promise<number[]> {
  const at = sql`${since.toISOString()}::timestamptz`;
  const { rows } = await getDb().execute<{ id: number }>(sql`
    SELECT r.id FROM role_matches m
    INNER JOIN roles r ON r.id = m.role_id AND r.updated_at < ${at}
    INNER JOIN companies c ON c.id = r.company_id AND c.updated_at < ${at}
    WHERE m.user_id = ${userId} AND m.is_current AND m.role_id = ANY(${sql.param(roleIds)}::int[])
      AND NOT EXISTS (SELECT 1 FROM roles d
        WHERE d.duplicate_of_role_id = r.id AND d.updated_at >= ${at})
      AND NOT EXISTS (SELECT 1 FROM role_locations l
        WHERE l.role_id = r.id AND l.updated_at >= ${at})`);
  return rows.map((row) => row.id);
}

async function insertMatches(
  tx: DbOrTx,
  userId: number,
  matches: ComputedMatch[],
  now: Date,
): Promise<void> {
  const BATCH = 500;
  for (let start = 0; start < matches.length; start += BATCH) {
    const batch = matches.slice(start, start + BATCH);
    await tx
      .insert(roleMatches)
      .values(
        batch.map((match) => ({
          userId,
          roleId: match.roleId,
          score: match.score,
          rankScore: match.score,
          isOutsidePreferences: match.isOutsidePreferences,
          reasons: match.reasons,
          scoreWithoutPay: match.scoreWithoutPay,
          isOutsideWithoutPay: match.isOutsideWithoutPay,
          aiKey: match.aiKey,
          computedAt: now,
          createdAt: now,
          updatedAt: now,
        })),
      )
      .onConflictDoUpdate({
        target: [roleMatches.userId, roleMatches.roleId],
        set: {
          score: sql`excluded.score`,
          isOutsidePreferences: sql`excluded.is_outside_preferences`,
          reasons: sql`excluded.reasons`,
          scoreWithoutPay: sql`excluded.score_for_assistants`,
          isOutsideWithoutPay: sql`excluded.is_outside_for_assistants`,
          computedAt: sql`excluded.computed_at`,
          updatedAt: sql`excluded.updated_at`,
          isCurrent: true,
          aiNote: sql`CASE WHEN ${roleMatches.aiKey} = excluded.ai_key THEN ${roleMatches.aiNote} END`,
          aiAdjustment: sql`CASE WHEN ${roleMatches.aiKey} = excluded.ai_key THEN ${roleMatches.aiAdjustment} ELSE 0 END`,
          rankScore: sql`CASE WHEN ${roleMatches.aiKey} = excluded.ai_key
            THEN LEAST(${CEILING(sql`excluded.reasons`)}, GREATEST(0, excluded.score + ${roleMatches.aiAdjustment}))
            ELSE excluded.score END`,
          aiKey: sql`excluded.ai_key`,
        },
        // The key covers the posting and the reasons; the rest is compared outright.
        setWhere: sql`${roleMatches.aiKey} IS DISTINCT FROM excluded.ai_key
          OR ${roleMatches.score} <> excluded.score
          OR ${roleMatches.isOutsidePreferences} <> excluded.is_outside_preferences
          OR ${roleMatches.reasons} <> excluded.reasons
          OR ${roleMatches.scoreWithoutPay} IS DISTINCT FROM excluded.score_for_assistants
          OR ${roleMatches.isOutsideWithoutPay} IS DISTINCT FROM excluded.is_outside_for_assistants
          OR NOT ${roleMatches.isCurrent}`,
      });
  }
}

export async function loadSummary(
  userId: number,
): Promise<{ computedAt: Date; consideredCount: number } | null> {
  const [row] = await getDb()
    .select({
      computedAt: candidateMatchSummaries.computedAt,
      consideredCount: candidateMatchSummaries.consideredCount,
    })
    .from(candidateMatchSummaries)
    .where(eq(candidateMatchSummaries.userId, userId))
    .limit(1);
  return row ?? null;
}

/**
 * The rows a list may show: this candidate's, still current, for a role that
 * is still open and is the shown posting of its group.
 */
const LIVE = (userId: number) => sql`
  FROM role_matches m
  INNER JOIN roles r
    ON r.id = m.role_id AND r.closed_at IS NULL AND r.duplicate_of_role_id IS NULL
    AND (r.owner_user_id IS NULL OR r.owner_user_id = m.user_id)
  INNER JOIN companies c ON c.id = r.company_id AND c.deleted_at IS NULL
  WHERE m.user_id = ${userId} AND m.is_current`;

/** Postings in the same group as `r`: itself and the open ones folded under it. */
const GROUP = sql`(g.id = r.id OR g.duplicate_of_role_id = r.id) AND g.closed_at IS NULL`;

/** A private role is always stored as 'elsewhere': whether it is remote is what it says. */
const IS_REMOTE = sql`(g.india_fit IN ('remote_india', 'remote_unclear')
  OR (g.owner_user_id IS NOT NULL AND g.is_remote IS TRUE))`;

/**
 * Who is reading. `own`: the candidate, on their own screens. `withoutPay`: a connected
 * assistant, for whom no score, mark, order, count or page may depend on the private
 * minimum. That rules out the AI's nudge too: which roles get one depends on the full score.
 */
export type Reader = 'own' | 'withoutPay';
const COLUMNS: Record<Reader, { score: SQL; rank: SQL; isOutside: SQL }> = {
  own: {
    // The score with the AI's nudge: what the list is sorted by is what it shows.
    score: capped(sql`m.rank_score`, sql`m.reasons`),
    rank: capped(sql`m.rank_score`, sql`m.reasons`),
    isOutside: sql`m.is_outside_preferences`,
  },
  withoutPay: {
    score: capped(sql`m.score_for_assistants`, sql`m.reasons`),
    rank: capped(sql`m.score_for_assistants`, sql`m.reasons`),
    isOutside: sql`m.is_outside_for_assistants`,
  },
};

const viewsFor = (reader: Reader): Record<MatchView, SQL> => {
  const { isOutside } = COLUMNS[reader];
  return {
    fits: sql`NOT ${isOutside} AND m.state <> 'dismissed'`,
    outside: sql`${isOutside} AND m.state <> 'dismissed'`,
    saved: sql`m.state = 'saved' AND ${isOutside} IS NOT NULL`,
    dismissed: sql`m.state = 'dismissed' AND ${isOutside} IS NOT NULL`,
  };
};

/** The two lists of jobs to choose from without these roles, whichever posting of the job it was. */
const withoutRoles = (views: Record<MatchView, SQL>, roleIds: number[]): Record<MatchView, SQL> => {
  if (roleIds.length === 0) return views;
  const isNone = sql`NOT EXISTS (
    SELECT 1 FROM roles g WHERE (g.id = r.id OR g.duplicate_of_role_id = r.id)
      AND g.id = ANY(${sql.param(roleIds)}::int[]))`;
  return {
    ...views,
    fits: sql`${views.fits} AND ${isNone}`,
    outside: sql`${views.outside} AND ${isNone}`,
  };
};

/** Points an old posting gives away in the order only. The score shown is not touched. */
const staleness = (now: Date): SQL => {
  const olderThan = (days: number) =>
    sql`r.posted_at < ${new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString()}::timestamptz`;
  return sql`(CASE WHEN ${olderThan(120)} THEN 35 WHEN ${olderThan(OLD_POSTING_DAYS)} THEN 20
    WHEN ${olderThan(30)} THEN 8 ELSE 0 END)`;
};

/** `%`, `_` and `\` in what someone typed mean themselves, not "anything". */
const likePattern = (text: string) => `%${text.replace(/[\\%_]/g, '\\$&')}%`;

/** Every typed word is in the title or in the company's name: "designer quill" finds both. */
const named = (search: string): SQL =>
  sql.join(
    search
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 8)
      .map((word) => sql`concat_ws(' ', r.title, c.name) ILIKE ${likePattern(word)} ESCAPE '\\'`),
    sql` AND `,
  );

/** The first open jobs with these words, for the search in the bar: what fits before the rest. */
export async function loadJobsNamed(
  userId: number,
  search: string,
  limit: number,
  now: Date,
): Promise<{ roleId: number; title: string; companyName: string; isOutside: boolean }[]> {
  const { isOutside, rank } = COLUMNS.own;
  const { rows } = await getDb().execute<{
    role_id: number;
    title: string;
    company_name: string;
    is_outside: boolean;
  }>(sql`
    SELECT r.id AS role_id, r.title, c.name AS company_name, ${isOutside} AS is_outside
    ${LIVE(userId)} AND ${isOutside} IS NOT NULL AND m.state <> 'dismissed' AND ${named(search)}
    ORDER BY ${isOutside}, ${rank} - ${staleness(now)} DESC, r.posted_at DESC NULLS LAST, r.id
    LIMIT ${limit}`);
  return rows.map((row) => ({
    roleId: row.role_id,
    title: row.title,
    companyName: row.company_name,
    isOutside: row.is_outside,
  }));
}

export async function loadMatchList(
  userId: number,
  filters: MatchFilters,
  now: Date,
  reader: Reader = 'own',
  leaveOut: number[] = [],
  among: number[] | null = null,
): Promise<MatchList> {
  const db = getDb();
  const VIEW = withoutRoles(viewsFor(reader), leaveOut);
  const { rank } = COLUMNS[reader];
  const counted = await db.execute<Record<MatchView, number>>(sql`
    SELECT
      (count(*) FILTER (WHERE ${VIEW.fits}))::int AS fits,
      (count(*) FILTER (WHERE ${VIEW.outside}))::int AS outside,
      (count(*) FILTER (WHERE ${VIEW.saved}))::int AS saved,
      (count(*) FILTER (WHERE ${VIEW.dismissed}))::int AS dismissed
    ${LIVE(userId)}`);
  const counts = counted.rows[0] ?? { fits: 0, outside: 0, saved: 0, dismissed: 0 };

  const where: SQL[] = [];
  if (filters.search) {
    where.push(named(filters.search));
  }
  if (among) where.push(sql`r.id = ANY(${sql.param(among)}::int[])`);
  const places: SQL[] = [];
  if (filters.cities.length > 0) {
    places.push(sql`EXISTS (
      SELECT 1 FROM role_locations l INNER JOIN roles g ON g.id = l.role_id
      WHERE ${GROUP} AND l.deleted_at IS NULL
        AND l.india_city = ANY(${sql.param(filters.cities)}::text[]))`);
  }
  if (filters.isRemote) {
    places.push(sql`EXISTS (
      SELECT 1 FROM roles g
      WHERE ${GROUP} AND ${IS_REMOTE})`);
  }
  if (places.length > 0) where.push(sql`(${sql.join(places, sql` OR `)})`);
  if (filters.engagement) where.push(sql`r.engagement = ${filters.engagement}`);
  if (filters.fundingStage) where.push(sql`c.funding_stage = ${filters.fundingStage}`);
  if (filters.companySize) where.push(sql`c.size_band = ${filters.companySize}`);
  if (filters.industry) where.push(sql`c.industry = ${filters.industry}`);
  if (filters.postedWithinDays) {
    const since = new Date(now.getTime() - filters.postedWithinDays * 24 * 60 * 60 * 1000);
    where.push(sql`r.posted_at >= ${since.toISOString()}::timestamptz`);
  }
  // Looked for by name, it is found wherever it stands.
  const views = filters.search ? viewsFor(reader) : VIEW;
  const narrowed = sql`${LIVE(userId)} AND ${sql.join([sql`true`, ...where], sql` AND `)}`;
  const filtered = sql`${narrowed} AND ${views[filters.view]}`;

  const foundIn = await db.execute<Record<MatchView, number>>(sql`
    SELECT
      (count(*) FILTER (WHERE ${views.fits}))::int AS fits,
      (count(*) FILTER (WHERE ${views.outside}))::int AS outside,
      (count(*) FILTER (WHERE ${views.saved}))::int AS saved,
      (count(*) FILTER (WHERE ${views.dismissed}))::int AS dismissed
    ${narrowed}`);
  const found = foundIn.rows[0] ?? { fits: 0, outside: 0, saved: 0, dismissed: 0 };
  const total = found[filters.view];
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(filters.page, pageCount);

  const order =
    filters.sort === 'newest'
      ? sql`r.posted_at DESC NULLS LAST, ${rank} DESC, r.id`
      : // A posting that has been up for months is often filled: it comes after fresher ones.
        sql`${rank} - ${staleness(now)} DESC, r.posted_at DESC NULLS LAST, r.id`;
  const items = await loadItems(
    reader,
    sql`${filtered} ORDER BY ${order} LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`,
  );
  return { items, total, page, pageCount, counts, found };
}

/** "London" for "London, United Kingdom", and what is not known as it was written. */
const cityIn = remember((written: string) => {
  const { cities } = abroadOf(written);
  return cities.length === 1 ? cities[0]!.replace(/, [^,]+$/, '') : written;
}, 5000);

/** Roles as a list shows them. `rows` starts with LIVE and says which, in what order. */
async function loadItems(reader: Reader, rows: SQL): Promise<MatchListItem[]> {
  const { score, isOutside } = COLUMNS[reader];
  const result = await getDb().execute<{
    role_id: number;
    title: string;
    company_id: number;
    company_name: string;
    is_company_reviewed: boolean;
    is_private: boolean;
    company_domain: string | null;
    engagement: Engagement | null;
    contract_months: number | null;
    work_mode: WorkMode | null;
    funding_stage: string | null;
    industry: string | null;
    posted_at: Date | null;
    score: number;
    is_outside_preferences: boolean;
    state: MatchState;
    reasons: unknown;
    pay_min: number | null;
    pay_max: number | null;
    pay_currency: string | null;
    pay_interval: string | null;
    cities: string[] | null;
    is_in_india: boolean;
    is_remote_india: boolean | null;
    is_remote_unclear: boolean | null;
    saved_from: string | null;
  }>(sql`
    SELECT r.id AS role_id, r.title, r.engagement, r.contract_months, c.id AS company_id, c.name AS company_name,
           ${sql.raw(companyMayBeWrittenToSql('c'))} AS is_company_reviewed,
           coalesce(c.email_domain, c.website_domain) AS company_domain, c.funding_stage, c.industry,
           r.posted_at, ${score} AS score, ${isOutside} AS is_outside_preferences, m.state, m.reasons,
           r.pay_min, r.pay_max, r.pay_currency, r.pay_interval,
           r.owner_user_id IS NOT NULL AS is_private,
           (SELECT p.work_mode FROM posted_roles p WHERE p.role_id = r.id) AS work_mode,
           -- One in India goes by its cities there; one abroad by its places as they were written.
           (SELECT array_agg(DISTINCT coalesce(l.india_city, l.name) ORDER BY coalesce(l.india_city, l.name))
              FROM role_locations l INNER JOIN roles g ON g.id = l.role_id
             WHERE ${GROUP} AND l.deleted_at IS NULL
               AND (l.india_city IS NOT NULL OR g.owner_user_id IS NOT NULL OR NOT EXISTS (
                 SELECT 1 FROM roles g WHERE ${GROUP} AND g.india_fit <> 'elsewhere'))) AS cities,
           EXISTS (SELECT 1 FROM role_locations l INNER JOIN roles g ON g.id = l.role_id
             WHERE ${GROUP} AND l.deleted_at IS NULL AND l.is_india) AS is_in_india,
           (SELECT bool_or(g.india_fit = 'remote_india') FROM roles g WHERE ${GROUP}) AS is_remote_india,
           (SELECT bool_or(g.india_fit = 'remote_unclear' OR (g.owner_user_id IS NOT NULL AND g.is_remote))
              FROM roles g WHERE ${GROUP}) AS is_remote_unclear,
           -- Whose match it is decides whose source is read.
           (SELECT s.site FROM job_sources s WHERE s.role_id = r.id AND s.user_id = m.user_id) AS saved_from
     ${rows}`);

  return result.rows.map((row) => ({
    roleId: row.role_id,
    title: row.title,
    companyId: row.company_id,
    companyName: row.company_name,
    isCompanyReviewed: row.is_company_reviewed,
    isAddedByYou: row.is_private,
    savedFrom: reader === 'own' ? row.saved_from : null,
    unreviewedDomain: row.is_company_reviewed ? null : row.company_domain,
    cities: [...new Set((row.cities ?? []).map(cityIn))],
    isInIndia: row.is_in_india,
    remote: row.is_remote_india ? 'india' : row.is_remote_unclear ? 'unclear' : null,
    engagement: row.engagement,
    contractMonths: row.contract_months,
    workMode: row.work_mode,
    fundingStage: row.funding_stage,
    industry: row.industry,
    postedAt: row.posted_at ? new Date(row.posted_at) : null,
    score: row.score,
    isOutsidePreferences: row.is_outside_preferences,
    state: row.state,
    pay:
      row.pay_currency && (row.pay_min !== null || row.pay_max !== null)
        ? {
            min: row.pay_min,
            max: row.pay_max,
            currency: row.pay_currency,
            interval: row.pay_interval ?? 'unstated',
          }
        : null,
    topReasons: topReasons(readReasons(row.reasons, reader), row.is_outside_preferences),
    misses: row.is_outside_preferences
      ? [
          ...new Set(
            readReasons(row.reasons, reader).flatMap((reason) =>
              reason.kind === 'outside' ? [reason.dimension] : [],
            ),
          ),
        ]
      : [],
  }));
}

/**
 * Roles for the morning picks: new, a good fit, at a company Rolish has reviewed, and not yet
 * saved or put aside. Best first.
 */
export async function loadNewFits(
  userId: number,
  options: { since: Date; minScore: number; limit: number },
): Promise<MatchListItem[]> {
  const { score, rank } = COLUMNS.own;
  return loadItems(
    'own',
    sql`${LIVE(userId)} AND ${viewsFor('own').fits} AND m.state = 'new'
      AND ${sql.raw(companyIsReviewedSql('c'))} AND r.owner_user_id IS NULL
      AND ${score} >= ${options.minScore}
      AND coalesce(r.posted_at, r.first_seen_at) >= ${options.since.toISOString()}::timestamptz
      ORDER BY ${rank} DESC, r.posted_at DESC NULLS LAST, r.id
      LIMIT ${options.limit}`,
  );
}

/** These roles, while they are open and not put aside. In no particular order. */
export async function loadItemsByRole(userId: number, roleIds: number[]): Promise<MatchListItem[]> {
  if (roleIds.length === 0) return [];
  return loadItems(
    'own',
    sql`${LIVE(userId)} AND m.state <> 'dismissed' AND r.id = ANY(${sql.param(roleIds)}::int[])`,
  );
}

/** Every role of one view that the search finds. The filters of the page work on these. */
export async function loadMatchIds(
  userId: number,
  search: string,
  leaveOut: number[] = [],
): Promise<Record<MatchView, number[]>> {
  const views = withoutRoles(viewsFor('own'), search ? [] : leaveOut);
  const found = search ? sql` AND ${named(search)}` : sql``;
  const { rows } = await getDb().execute<{ id: number } & Record<MatchView, boolean>>(sql`
    SELECT r.id, (${views.fits}) AS fits, (${views.outside}) AS outside,
      (${views.saved}) AS saved, (${views.dismissed}) AS dismissed
    ${LIVE(userId)}${found}`);
  const idsOf = (view: MatchView) => rows.flatMap((row) => (row[view] ? [row.id] : []));
  return {
    fits: idsOf('fits'),
    outside: idsOf('outside'),
    saved: idsOf('saved'),
    dismissed: idsOf('dismissed'),
  };
}

/** Stored reasons are checked on the way out, like anything else read back as JSON. */
function readReasons(value: unknown, reader: Reader = 'own'): MatchReason[] {
  const parsed = matchReasonsSchema.safeParse(value);
  const reasons = parsed.success ? parsed.data : [];
  return reader === 'own' ? reasons : reasons.filter((reason) => reason.dimension !== 'pay');
}

/** Every row in the list fits these, so they say nothing about one role over another. */
const SAME_FOR_ALL = new Set<MatchReason['dimension']>(['title', 'location', 'seniority']);

/**
 * For the list, two lines at most: what speaks for the role, and what is missing. The one
 * that tells roles apart comes first: the skills it asks for that the candidate has, then
 * other facts, then what every row has. A role outside the preferences says why instead of
 * what is missing. The page of the role has every reason.
 */
export function topReasons(reasons: MatchReason[], isOutside: boolean): MatchReason[] {
  const fits = reasons.filter((reason) => reason.kind === 'fit');
  const fit =
    fits.find((reason) => reason.dimension === 'skills') ??
    fits.find((reason) => !SAME_FOR_ALL.has(reason.dimension)) ??
    fits[0];
  const outside = isOutside ? reasons.find((reason) => reason.kind === 'outside') : undefined;
  const against =
    outside ??
    // Years that are not theirs weigh more than a tool they have not listed.
    reasons.find((reason) => reason.isFar) ??
    reasons.find((reason) => reason.kind === 'gap') ??
    // Pay in another currency: nobody has compared it, and the row shows the sum.
    reasons.find(
      (reason) => reason.dimension === 'pay' && reason.text.startsWith('Pay is posted in'),
    );
  return (outside ? [outside, fit] : [fit, against]).filter((reason) => reason !== undefined);
}

export async function loadMatch(userId: number, roleId: number): Promise<MatchDetail | null> {
  const [row] = await getDb()
    .select({
      score: capped(roleMatches.rankScore, roleMatches.reasons),
      aiAdjustment: sql<number>`${capped(roleMatches.rankScore, roleMatches.reasons)} - ${capped(roleMatches.score, roleMatches.reasons)}`,
      isOutsidePreferences: roleMatches.isOutsidePreferences,
      state: roleMatches.state,
      reasons: roleMatches.reasons,
      aiNote: roleMatches.aiNote,
      computedAt: roleMatches.computedAt,
    })
    .from(roleMatches)
    .where(and(eq(roleMatches.userId, userId), eq(roleMatches.roleId, roleId)))
    .limit(1);
  return row ? { ...row, reasons: readReasons(row.reasons) } : null;
}

/** One match as an assistant may see it: nothing in it comes from the private minimum. */
export async function loadMatchWithoutPay(
  userId: number,
  roleId: number,
): Promise<MatchWithoutPay | null> {
  const [row] = await getDb()
    .select({
      // LEAST ignores a null, so "not worked out yet" has to be kept as one.
      score: sql<
        number | null
      >`CASE WHEN ${roleMatches.scoreWithoutPay} IS NOT NULL THEN ${capped(roleMatches.scoreWithoutPay, roleMatches.reasons)} END`,
      reasons: roleMatches.reasons,
    })
    .from(roleMatches)
    .where(and(eq(roleMatches.userId, userId), eq(roleMatches.roleId, roleId)))
    .limit(1);
  if (!row || row.score === null) return null;
  return { score: row.score, reasons: readReasons(row.reasons, 'withoutPay') };
}

/**
 * The match for a job the candidate just added: scored at once and kept as saved, so that it is
 * always where they left it. The next recompute works it out again with all the others.
 */
export async function writeAddedMatch(
  tx: DbOrTx,
  userId: number,
  match: ComputedMatch,
  now: Date,
): Promise<void> {
  await insertMatches(tx, userId, [match], now);
  await tx
    .update(roleMatches)
    .set({ state: 'saved', stateChangedAt: now, updatedAt: now })
    .where(
      and(
        eq(roleMatches.userId, userId),
        eq(roleMatches.roleId, match.roleId),
        ne(roleMatches.state, 'saved'),
      ),
    );
}

export async function loadSavedRoleIds(userId: number): Promise<number[]> {
  const rows = await getDb()
    .select({ roleId: roleMatches.roleId })
    .from(roleMatches)
    .where(and(eq(roleMatches.userId, userId), eq(roleMatches.state, 'saved')));
  return rows.map((row) => row.roleId);
}

/** Keep one match that no recompute has written, so that it can be saved or put aside. */
export async function writeOneMatch(
  userId: number,
  match: ComputedMatch,
  now: Date,
): Promise<void> {
  await getDb().transaction(async (tx) => {
    await lockCandidateMatches(tx, userId);
    await insertMatches(tx, userId, [match], now);
  });
}

export interface OwnScore {
  score: number;
  isOutside: boolean;
  state: MatchState;
}

/** The candidate's current score for every job that has one, for a list of all jobs. */
export async function loadOwnScores(userId: number): Promise<Map<number, OwnScore>> {
  const { rows } = await getDb().execute<{
    role_id: number;
    score: number;
    is_outside: boolean;
    state: MatchState;
  }>(sql`
    SELECT m.role_id, ${COLUMNS.own.score} AS score, ${COLUMNS.own.isOutside} AS is_outside, m.state
    FROM role_matches m WHERE m.user_id = ${userId} AND m.is_current`);
  return new Map(
    rows.map((row) => [
      row.role_id,
      { score: row.score, isOutside: row.is_outside, state: row.state },
    ]),
  );
}

/** Returns the state it had before, or null when this candidate has no such match. */
export async function updateMatchState(
  userId: number,
  roleId: number,
  state: MatchState,
  now: Date,
): Promise<MatchState | null> {
  const result = await getDb().execute<{ previous: MatchState }>(sql`
    WITH old AS (
      SELECT id, state FROM role_matches
      WHERE user_id = ${userId} AND role_id = ${roleId}
      FOR UPDATE
    )
    UPDATE role_matches m
    SET state = ${state}, state_changed_at = ${now.toISOString()}::timestamptz,
        updated_at = ${now.toISOString()}::timestamptz
    FROM old
    WHERE m.id = old.id
    RETURNING old.state AS previous`);
  return result.rows[0]?.previous ?? null;
}

/** The best current fits that have no AI note yet. */
export async function loadTopFitsWithoutNote(
  userId: number,
  limit: number,
): Promise<{ roleId: number; score: number; reasons: MatchReason[]; aiKey: string | null }[]> {
  const result = await getDb().execute<{
    role_id: number;
    score: number;
    reasons: unknown;
    ai_note: string | null;
    ai_key: string | null;
  }>(sql`
    SELECT m.role_id, m.score, m.reasons, m.ai_note, m.ai_key
    ${LIVE(userId)} AND ${viewsFor('own').fits}
    ORDER BY m.score DESC, r.posted_at DESC NULLS LAST, r.id
    LIMIT ${limit}`);
  return result.rows
    .filter((row) => row.ai_note === null)
    .map((row) => ({
      roleId: row.role_id,
      score: row.score,
      reasons: readReasons(row.reasons),
      aiKey: row.ai_key,
    }));
}

/** What to do about one note: ask the AI, leave it because the match changed, or stop for today. */
export type NoteClaim = 'ask' | 'stale' | 'used_up';

/**
 * Count one question to the AI before it is asked. One person's claims take turns, so the
 * daily limit holds with any number of workers. Nothing is counted for a match that has
 * changed, or got its note, since it was read.
 */
export async function claimNote(
  userId: number,
  match: { roleId: number; aiKey: string | null },
  now: Date,
): Promise<NoteClaim> {
  const at = now.toISOString();
  return getDb().transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${`matching:notes:${userId}`}, 0))`,
    );
    const current = await tx.execute(sql`
      SELECT 1 FROM role_matches
      WHERE user_id = ${userId} AND role_id = ${match.roleId}
        AND ai_key = ${match.aiKey} AND ai_note IS NULL AND is_current`);
    if (current.rows.length === 0) return 'stale';
    await tx.execute(sql`
      DELETE FROM match_note_usage
      WHERE user_id = ${userId} AND created_at <= ${at}::timestamptz - interval '24 hours'`);
    const used = await tx.execute<{ n: number }>(
      sql`SELECT count(*)::int AS n FROM match_note_usage WHERE user_id = ${userId}`,
    );
    if ((used.rows[0]?.n ?? 0) >= MATCH_NOTES_PER_DAY) return 'used_up';
    await tx.execute(sql`
      INSERT INTO match_note_usage (user_id, created_at) VALUES (${userId}, ${at}::timestamptz)`);
    return 'ask';
  });
}

/**
 * Attach an AI note to the match it was written for. `aiKey` is the key the match had
 * when the AI was asked: if the match has changed since, nothing is written.
 */
export async function writeAiNote(
  userId: number,
  roleId: number,
  note: { text: string; adjustment: number },
  now: Date,
  aiKey: string | null,
): Promise<void> {
  if (aiKey === null) return;
  await getDb()
    .update(roleMatches)
    .set({
      aiNote: note.text,
      aiAdjustment: note.adjustment,
      rankScore: sql`LEAST(${CEILING(roleMatches.reasons)}, GREATEST(0, ${roleMatches.score} + ${note.adjustment}))`,
      updatedAt: now,
    })
    .where(
      and(
        eq(roleMatches.userId, userId),
        eq(roleMatches.roleId, roleId),
        eq(roleMatches.aiKey, aiKey),
      ),
    );
}

/** Companies with an open role this candidate is matched to and has not dismissed. */
export async function loadMatchedCompanyIds(userId: number): Promise<number[]> {
  const result = await getDb().execute<{ company_id: number }>(sql`
    SELECT DISTINCT r.company_id FROM role_matches m JOIN roles r ON r.id = m.role_id
    WHERE m.user_id = ${userId} AND m.is_current AND m.state <> 'dismissed' AND r.closed_at IS NULL
      AND (r.owner_user_id IS NULL OR r.owner_user_id = m.user_id)
    ORDER BY r.company_id LIMIT 1000`);
  return result.rows.map((row) => row.company_id);
}

export interface MatchedRole {
  roleId: number;
  title: string;
  companyId: number;
  companyName: string;
}

/** What Matches shows the candidate: the open roles that fit, and any they saved. Best first. */
export async function loadMatchedRoles(userId: number): Promise<MatchedRole[]> {
  const result = await getDb().execute<{
    role_id: number;
    title: string;
    company_id: number;
    company_name: string;
  }>(sql`
    SELECT r.id AS role_id, r.title, r.company_id, c.name AS company_name
    FROM role_matches m JOIN roles r ON r.id = m.role_id JOIN companies c ON c.id = r.company_id
    WHERE m.user_id = ${userId} AND m.is_current AND m.state <> 'dismissed' AND r.closed_at IS NULL
      AND (r.owner_user_id IS NULL OR r.owner_user_id = m.user_id)
      AND r.duplicate_of_role_id IS NULL AND c.deleted_at IS NULL AND (m.state = 'saved' OR NOT m.is_outside_preferences)
    ORDER BY (m.state = 'saved') DESC, m.rank_score DESC, r.id LIMIT 1000`);
  return result.rows.map((row) => ({
    roleId: row.role_id,
    title: row.title,
    companyId: row.company_id,
    companyName: row.company_name,
  }));
}
