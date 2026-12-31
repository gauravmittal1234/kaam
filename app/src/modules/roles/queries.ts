import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lt,
  notInArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { getDb, type DbOrTx } from '@/lib/db';
import { companies } from '@/lib/db/schema';
import type { Engagement } from '@/lib/engagement';
import type { BoardStamp, FeedPay, FeedRole } from '@/ports/job-feed';
import { detectIndiaFit, type PlacedLocation } from './location';
import {
  boardStamps,
  boardStops,
  refusedPostings,
  roleLocations,
  roleSyncRuns,
  roles,
  type IndiaFit,
  type RolePayInterval,
  type RoleProvider,
} from './schema';
import type { MatchableRole, RoleDetail, SyncRun, SyncSummary } from './types';

/** All database access for roles. Roles are closed, never deleted. */

/** Missing from this many successful syncs in a row closes a role. */
export const MISSES_BEFORE_CLOSING = 2;
/** And it must have been gone this long: a board read every hour may be wrong for two. */
export const HOURS_BEFORE_CLOSING = 12;
/** Readings are kept this long, and the newest good one of each company for as long as it is. */
const RUNS_KEPT_DAYS = 30;

export interface PreparedRole extends Omit<FeedRole, 'engagement' | 'contractMonths'> {
  engagement: Engagement | null;
  contractMonths: number | null;
  indiaFit: IndiaFit;
  placed: PlacedLocation[];
  contentHash: string;
}

export async function lockCompanyRoles(tx: DbOrTx, companyId: number): Promise<void> {
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtextextended(${`roles:company:${companyId}`}, 0))`,
  );
}

// ---------------------------------------------------------------------------
// Sync runs
// ---------------------------------------------------------------------------

export async function startSyncRun(companyId: number, now: Date): Promise<number> {
  const [row] = await getDb()
    .insert(roleSyncRuns)
    .values({ companyId, startedAt: now })
    .returning({ id: roleSyncRuns.id });
  if (!row) throw new Error('Sync run was not created.');
  return row.id;
}

export async function finishSyncRun(
  id: number,
  values: {
    status: 'succeeded' | 'failed';
    finishedAt: Date;
    fetchedCount?: number;
    skippedCount?: number;
    newCount?: number;
    updatedCount?: number;
    closedCount?: number;
    reopenedCount?: number;
    onBoard?: number | null;
    error?: string | null;
  },
  tx: DbOrTx = getDb(),
): Promise<void> {
  await tx
    .update(roleSyncRuns)
    .set({ ...values, error: values.error?.slice(0, 500) ?? null, updatedAt: values.finishedAt })
    .where(eq(roleSyncRuns.id, id));
}

/** Whether roles changed after matching was last told so. */
export async function firstUnannouncedChange(changedJob: string): Promise<Date | null> {
  const { rows } = await getDb().execute<{ at: Date | string | null }>(sql`
    SELECT min(finished_at) AS at FROM role_sync_runs
    WHERE new_count + updated_count + closed_count + reopened_count > 0
      AND finished_at > coalesce(
        (SELECT max(created_at) FROM jobs WHERE kind = ${changedJob}), '-infinity')`);
  const at = rows[0]?.at;
  return at ? new Date(at) : null;
}

/** Whether a board is being read, or is about to be. */
export async function isRoundRunning(syncJob: string): Promise<boolean> {
  const { rows } = await getDb().execute(sql`
    SELECT 1 FROM jobs WHERE status IN ('queued', 'running')
      AND (kind = ${syncJob} OR kind LIKE ${`${syncJob}.%`}) LIMIT 1`);
  return rows.length > 0;
}

/** Whether the next round has begun or begins before then, and with it every board. */
export async function isRoundDue(scheduleJob: string, before: Date): Promise<boolean> {
  const { rows } = await getDb().execute(sql`
    SELECT 1 FROM jobs WHERE kind = ${scheduleJob}
      AND (status = 'running' OR (status = 'queued' AND run_at <= ${before.toISOString()}::timestamptz))
    LIMIT 1`);
  return rows.length > 0;
}

/** The companies whose board somebody tried to read since. */
export async function loadReadSince(since: Date): Promise<Set<number>> {
  const { rows } = await getDb().execute<{ company_id: number }>(sql`
    SELECT DISTINCT company_id FROM role_sync_runs
    WHERE started_at >= ${since.toISOString()}::timestamptz`);
  return new Set(rows.map((row) => row.company_id));
}

export async function bringScheduleForward(scheduleJob: string, latest: Date): Promise<void> {
  const at = latest.toISOString();
  await getDb().execute(sql`
    UPDATE jobs SET run_at = ${at}::timestamptz, updated_at = now()
    WHERE kind = ${scheduleJob} AND status = 'queued' AND run_at > ${at}::timestamptz`);
}

/** Drop old readings, and the finished jobs that made them. */
export async function forgetOldSyncs(now: Date, syncJob: string): Promise<number> {
  const before = sql`${now.toISOString()}::timestamptz - make_interval(days => ${RUNS_KEPT_DAYS})`;
  const { rowCount } = await getDb().execute(sql`
    DELETE FROM role_sync_runs r WHERE r.started_at < ${before} AND r.id NOT IN (
      SELECT max(id) FROM role_sync_runs WHERE status = 'succeeded' GROUP BY company_id)`);
  await getDb().execute(sql`
    DELETE FROM jobs WHERE status IN ('done', 'dead') AND finished_at < ${before}
      AND (kind = ${syncJob} OR kind LIKE ${`${syncJob}.%`})`);
  return rowCount ?? 0;
}

// ---------------------------------------------------------------------------
// What was read before
// ---------------------------------------------------------------------------

/** Everything is read again after this long, in case a board says "unchanged" when it is not. */
const STAMP_HOURS = 24;

export async function loadBoardStamp(
  companyId: number,
  board: string,
  rules: number,
  now: Date,
): Promise<BoardStamp | null> {
  const [row] = await getDb()
    .select({ etag: boardStamps.etag, lastModified: boardStamps.lastModified })
    .from(boardStamps)
    .where(
      and(
        eq(boardStamps.companyId, companyId),
        eq(boardStamps.board, board),
        eq(boardStamps.rules, rules),
        gt(boardStamps.updatedAt, new Date(now.getTime() - STAMP_HOURS * 3_600_000)),
      ),
    );
  return row ?? null;
}

/** Null takes away the old one: what was just read cannot stand for the whole board. */
export async function saveBoardStamp(
  tx: DbOrTx,
  companyId: number,
  values: { board: string; rules: number; stamp: BoardStamp | null; now: Date },
): Promise<void> {
  const { board, rules, stamp, now } = values;
  if (!stamp || (!stamp.etag && !stamp.lastModified)) {
    await tx.delete(boardStamps).where(eq(boardStamps.companyId, companyId));
    return;
  }
  const row = { board, rules, ...stamp, updatedAt: now };
  await tx
    .insert(boardStamps)
    .values({ companyId, ...row })
    .onConflictDoUpdate({ target: boardStamps.companyId, set: row });
}

/** Why a board is left alone: it refused us, or another of its system did. Null: it is not. */
export async function loadBoardStop(companyId: number, board: string): Promise<string | null> {
  const [provider = ''] = board.split('/');
  // A stop counts for as long as staff can see it, and that is while the company has that board.
  const [row] = await getDb()
    .select({ reason: boardStops.reason })
    .from(boardStops)
    .innerJoin(
      companies,
      and(
        eq(companies.id, boardStops.companyId),
        isNull(companies.deletedAt),
        eq(boardStops.board, sql`${companies.boardProvider} || '/' || ${companies.boardToken}`),
      ),
    )
    .where(
      or(
        and(eq(boardStops.companyId, companyId), eq(boardStops.board, board)),
        and(boardStops.stopsFamily, sql`${companies.boardProvider} = ${provider}`),
      ),
    )
    .orderBy(desc(eq(boardStops.companyId, companyId)))
    .limit(1);
  return row?.reason ?? null;
}

export async function saveBoardStop(
  companyId: number,
  board: string,
  { reason, stopsFamily }: { reason: string; stopsFamily: boolean },
  now: Date,
): Promise<void> {
  const row = { board, reason: reason.slice(0, 500), stopsFamily, updatedAt: now };
  await getDb()
    .insert(boardStops)
    .values({ companyId, ...row })
    .onConflictDoUpdate({ target: boardStops.companyId, set: row });
}

/** The large boards read less than `hours` ago: once a day is enough for them. */
export async function loadRestingBoards(
  now: Date,
  { onBoard, hours }: { onBoard: number; hours: number },
): Promise<Set<number>> {
  const { rows } = await getDb().execute<{ company_id: number }>(sql`
    SELECT DISTINCT company_id FROM role_sync_runs
    WHERE status = 'succeeded' AND on_board >= ${onBoard}
      AND started_at > ${now.toISOString()}::timestamptz - make_interval(hours => ${hours})`);
  return new Set(rows.map((row) => row.company_id));
}

/**
 * Close the jobs of these kinds of board that nobody saw for so long: their board was stopped or
 * switched off, or gives only a part of its list each time. Returns how many.
 */
export async function closeUnseen(
  providers: RoleProvider[],
  now: Date,
  days: number,
): Promise<number> {
  const rows = await getDb()
    .update(roles)
    .set({ closedAt: now, updatedAt: now })
    .where(
      and(
        inArray(roles.provider, providers),
        isNull(roles.closedAt),
        lt(roles.lastSeenAt, new Date(now.getTime() - days * 24 * 3_600_000)),
      ),
    )
    .returning({ id: roles.id });
  return rows.length;
}

/** The `listHash` of every posting of a board that was read, shown or refused. */
export async function loadListHashes(
  companyId: number,
  provider: RoleProvider,
): Promise<Map<string, string>> {
  const { rows } = await getDb().execute<{ external_id: string; list_hash: string }>(sql`
    SELECT external_id, list_hash FROM roles
    WHERE company_id = ${companyId} AND provider = ${provider} AND list_hash IS NOT NULL
    UNION ALL
    SELECT external_id, list_hash FROM refused_postings
    WHERE company_id = ${companyId} AND provider = ${provider} AND list_hash IS NOT NULL`);
  return new Map(rows.map((row) => [row.external_id, row.list_hash]));
}

export interface RefusedPosting {
  externalId: string;
  title: string;
  reason: 'money' | 'identity';
  quote: string;
  listHash: string | null;
}

/** Keep the refused ones, and forget those of `readIds` that were refused before and are not now. */
export async function saveRefusedPostings(
  tx: DbOrTx,
  input: {
    companyId: number;
    provider: RoleProvider;
    refused: RefusedPosting[];
    readIds: string[];
    now: Date;
  },
): Promise<void> {
  const { companyId, provider, refused, readIds, now } = input;
  if (readIds.length > 0) {
    await tx
      .delete(refusedPostings)
      .where(
        and(
          eq(refusedPostings.companyId, companyId),
          eq(refusedPostings.provider, provider),
          inArray(refusedPostings.externalId, readIds),
        ),
      );
  }
  for (const posting of refused) {
    const row = { ...posting, updatedAt: now };
    await tx
      .insert(refusedPostings)
      .values({ companyId, provider, ...row })
      .onConflictDoUpdate({
        target: [refusedPostings.companyId, refusedPostings.provider, refusedPostings.externalId],
        set: row,
      });
  }
}

export async function loadSyncRuns(companyId: number, limit = 20): Promise<SyncRun[]> {
  return getDb()
    .select({
      id: roleSyncRuns.id,
      companyId: roleSyncRuns.companyId,
      status: roleSyncRuns.status,
      startedAt: roleSyncRuns.startedAt,
      finishedAt: roleSyncRuns.finishedAt,
      fetchedCount: roleSyncRuns.fetchedCount,
      skippedCount: roleSyncRuns.skippedCount,
      newCount: roleSyncRuns.newCount,
      updatedCount: roleSyncRuns.updatedCount,
      closedCount: roleSyncRuns.closedCount,
      reopenedCount: roleSyncRuns.reopenedCount,
      error: roleSyncRuns.error,
    })
    .from(roleSyncRuns)
    .where(eq(roleSyncRuns.companyId, companyId))
    .orderBy(desc(roleSyncRuns.id))
    .limit(limit);
}

export async function loadSyncSummary(): Promise<SyncSummary> {
  const result = await getDb().execute<{
    last_succeeded_at: Date | null;
    open_roles: number;
    india_roles: number;
    companies_with_roles: number;
  }>(sql`
    SELECT
      (SELECT max(finished_at) FROM role_sync_runs WHERE status = 'succeeded') AS last_succeeded_at,
      count(*)::int AS open_roles,
      (count(*) FILTER (WHERE india_fit IN ('india', 'remote_india')))::int AS india_roles,
      count(DISTINCT company_id)::int AS companies_with_roles
    FROM roles
    WHERE closed_at IS NULL AND owner_user_id IS NULL`);
  const row = result.rows[0];
  return {
    lastSucceededAt: row?.last_succeeded_at ? new Date(row.last_succeeded_at) : null,
    openRoles: row?.open_roles ?? 0,
    indiaRoles: row?.india_roles ?? 0,
    companiesWithRoles: row?.companies_with_roles ?? 0,
  };
}

// ---------------------------------------------------------------------------
// Applying a board's postings
// ---------------------------------------------------------------------------

function columns(role: PreparedRole) {
  return {
    title: role.title,
    department: role.department,
    employmentType: role.employmentType,
    engagement: role.engagement,
    contractMonths: role.contractMonths,
    isRemote: role.isRemote,
    indiaFit: role.indiaFit,
    descriptionText: role.descriptionText,
    applyUrl: role.applyUrl,
    postedAt: role.postedAt,
    sourceUpdatedAt: role.updatedAt,
    payMin: role.pay?.min ?? null,
    payMax: role.pay?.max ?? null,
    payCurrency: role.pay?.currency ?? null,
    payInterval: (role.pay?.interval ?? null) as RolePayInterval | null,
    contentHash: role.contentHash,
    listHash: role.listHash ?? null,
  };
}

async function replaceLocations(
  tx: DbOrTx,
  roleId: number,
  placed: PlacedLocation[],
  now: Date,
  isNew: boolean,
  links: Record<string, string> = {},
): Promise<void> {
  if (!isNew) {
    await tx
      .update(roleLocations)
      .set({ deletedAt: now, updatedAt: now })
      .where(and(eq(roleLocations.roleId, roleId), isNull(roleLocations.deletedAt)));
  }
  if (placed.length === 0) return;
  await tx.insert(roleLocations).values(
    placed.map((place, position) => ({
      roleId,
      name: place.name,
      indiaCity: place.indiaCity,
      isIndia: place.isIndia,
      applyUrl: links[place.name] ?? null,
      position,
    })),
  );
}

export interface ApplyCounts {
  created: number;
  updated: number;
  closed: number;
  reopened: number;
}

/**
 * Bring a company's stored roles in line with what its board lists now.
 * Call inside a transaction that holds `lockCompanyRoles`.
 */
export async function applyPostings(
  tx: DbOrTx,
  input: {
    companyId: number;
    provider: RoleProvider;
    postings: PreparedRole[];
    now: Date;
    /** False for a partial list (sample data): roles not in it are left alone. */
    closeMissing: boolean;
    /** Ids of postings on the board that were not read this time, or could not be: not missing. */
    stillOnBoard?: string[];
    /** Ids of postings that are what was stored: seen, and open again if they were closed. */
    unchanged?: string[];
    /** Ids of postings that must not be shown any more, whatever was stored. */
    refused?: string[];
  },
): Promise<ApplyCounts> {
  const { companyId, provider, postings, now } = input;
  const counts: ApplyCounts = { created: 0, updated: 0, closed: 0, reopened: 0 };
  const existing = await tx
    .select({
      id: roles.id,
      externalId: roles.externalId,
      contentHash: roles.contentHash,
      listHash: roles.listHash,
      closedAt: roles.closedAt,
    })
    .from(roles)
    .where(and(eq(roles.companyId, companyId), eq(roles.provider, provider)));
  const known = new Map(existing.map((row) => [row.externalId, row]));

  const seenIds: number[] = [];
  const reopenedIds: number[] = [];
  const createdIds: number[] = [];
  for (const posting of postings) {
    const before = known.get(posting.externalId);
    if (!before) {
      const [row] = await tx
        .insert(roles)
        .values({
          companyId,
          provider,
          externalId: posting.externalId,
          ...columns(posting),
          firstSeenAt: now,
          lastSeenAt: now,
        })
        .returning({ id: roles.id });
      if (!row) throw new Error('Role row was not created.');
      await replaceLocations(tx, row.id, posting.placed, now, true, posting.placeLinks);
      createdIds.push(row.id);
      counts.created += 1;
      continue;
    }
    seenIds.push(before.id);
    if (before.closedAt) reopenedIds.push(before.id);
    if (before.contentHash !== posting.contentHash) {
      await tx
        .update(roles)
        .set({ ...columns(posting), updatedAt: now })
        .where(eq(roles.id, before.id));
      await replaceLocations(tx, before.id, posting.placed, now, false, posting.placeLinks);
      counts.updated += 1;
    } else if (posting.listHash && before.listHash !== posting.listHash) {
      await tx.update(roles).set({ listHash: posting.listHash }).where(eq(roles.id, before.id));
    }
  }
  for (const externalId of input.unchanged ?? []) {
    // One that was refused has no role.
    const before = known.get(externalId);
    if (!before) continue;
    seenIds.push(before.id);
    if (before.closedAt) reopenedIds.push(before.id);
  }
  // Only seen: `updated_at` stays, so that the list of all jobs is not built again for nothing.
  if (seenIds.length > 0) {
    await tx
      .update(roles)
      .set({ lastSeenAt: now, missedSyncCount: 0 })
      .where(inArray(roles.id, seenIds));
  }
  if (reopenedIds.length > 0) {
    await tx
      .update(roles)
      .set({ closedAt: null, updatedAt: now })
      .where(inArray(roles.id, reopenedIds));
    counts.reopened = reopenedIds.length;
  }

  const refused = new Set(input.refused ?? []);
  const refusedIds = existing.filter((row) => refused.has(row.externalId) && !row.closedAt);
  if (refusedIds.length > 0) {
    await tx
      .update(roles)
      .set({ closedAt: now, updatedAt: now })
      .where(
        inArray(
          roles.id,
          refusedIds.map((row) => row.id),
        ),
      );
    counts.closed += refusedIds.length;
  }

  const unread = new Set(input.stillOnBoard ?? []);
  const unreadIds = existing.filter((row) => unread.has(row.externalId)).map((row) => row.id);
  if (unreadIds.length > 0) {
    await tx
      .update(roles)
      .set({ lastSeenAt: now, missedSyncCount: 0 })
      .where(and(inArray(roles.id, unreadIds), isNull(roles.closedAt)));
  }

  if (input.closeMissing) {
    const onBoard = [...seenIds, ...createdIds, ...unreadIds];
    counts.closed += await countMissing(tx, {
      companyId,
      provider,
      now,
      which: onBoard.length ? notInArray(roles.id, onBoard) : undefined,
    });
  }

  await regroupDuplicates(tx, companyId, now);
  return counts;
}

/** One more reading without these open roles. Returns how many were closed by it. */
async function countMissing(
  tx: DbOrTx,
  input: { companyId: number; provider: RoleProvider; now: Date; which: SQL | undefined },
): Promise<number> {
  const { companyId, provider, now, which } = input;
  const goneSince = new Date(now.getTime() - HOURS_BEFORE_CLOSING * 3_600_000);
  const isGone = sql`${roles.missedSyncCount} + 1 >= ${MISSES_BEFORE_CLOSING}
    AND ${roles.lastSeenAt} <= ${goneSince.toISOString()}::timestamptz`;
  const missing = await tx
    .update(roles)
    .set({
      // Never past what the column holds, however often a board is read.
      missedSyncCount: sql`least(${roles.missedSyncCount} + 1, 1000)`,
      closedAt: sql`CASE WHEN ${isGone} THEN ${now.toISOString()}::timestamptz END`,
      updatedAt: sql`CASE WHEN ${isGone} THEN ${now.toISOString()}::timestamptz ELSE ${roles.updatedAt} END`,
    })
    .where(
      and(
        eq(roles.companyId, companyId),
        eq(roles.provider, provider),
        isNull(roles.closedAt),
        which,
      ),
    )
    .returning({ closedAt: roles.closedAt });
  return missing.filter((row) => row.closedAt !== null).length;
}

/**
 * The board says that nothing changed since it was last read. What was on it then still is, and
 * what was missing then is missing once more.
 */
export async function applyUnchanged(
  tx: DbOrTx,
  input: { companyId: number; provider: RoleProvider; now: Date },
): Promise<ApplyCounts> {
  const { companyId, provider, now } = input;
  await tx
    .update(roles)
    .set({ lastSeenAt: now })
    .where(
      and(
        eq(roles.companyId, companyId),
        eq(roles.provider, provider),
        isNull(roles.closedAt),
        eq(roles.missedSyncCount, 0),
      ),
    );
  const closed = await countMissing(tx, { ...input, which: gt(roles.missedSyncCount, 0) });
  // The next posting with the same words takes the place of one that closed.
  if (closed > 0) await regroupDuplicates(tx, companyId, now);
  return { created: 0, updated: 0, closed, reopened: 0 };
}

/**
 * Open postings of one company with the same title (ignoring case) and the same text
 * are one role posted several times. The earliest is shown; the rest point at it. A
 * contract and a full-time job are never one role, whatever their words. That is a habit of
 * job boards: roles posted on Rolish are left as the company posted them.
 */
async function regroupDuplicates(tx: DbOrTx, companyId: number, now: Date): Promise<void> {
  await tx.execute(sql`
    WITH grouped AS (
      SELECT id, min(id) OVER (PARTITION BY lower(title), md5(description_text),
        coalesce(engagement, 'full_time'),
        CASE WHEN provider = 'kaam' THEN id ELSE 0 END) AS keep
      FROM roles
      WHERE company_id = ${companyId} AND closed_at IS NULL AND owner_user_id IS NULL
    )
    UPDATE roles
    SET duplicate_of_role_id = NULLIF(grouped.keep, roles.id), updated_at = ${now}::timestamptz
    FROM grouped
    WHERE roles.id = grouped.id
      AND roles.duplicate_of_role_id IS DISTINCT FROM NULLIF(grouped.keep, roles.id)`);
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

function payOf(row: {
  payMin: number | null;
  payMax: number | null;
  payCurrency: string | null;
  payInterval: RolePayInterval | null;
}): FeedPay | null {
  if (!row.payCurrency || !row.payInterval) return null;
  return { min: row.payMin, max: row.payMax, currency: row.payCurrency, interval: row.payInterval };
}

async function loadLocations(
  roleIds: number[],
  tx: DbOrTx = getDb(),
): Promise<Map<number, PlacedLocation[]>> {
  const byRole = new Map<number, PlacedLocation[]>();
  if (roleIds.length === 0) return byRole;
  const rows = await tx
    .select({
      roleId: roleLocations.roleId,
      name: roleLocations.name,
      indiaCity: roleLocations.indiaCity,
      isIndia: roleLocations.isIndia,
    })
    .from(roleLocations)
    .where(and(inArray(roleLocations.roleId, roleIds), isNull(roleLocations.deletedAt)))
    .orderBy(asc(roleLocations.roleId), asc(roleLocations.position));
  for (const { roleId, ...place } of rows) {
    byRole.set(roleId, [...(byRole.get(roleId) ?? []), place]);
  }
  return byRole;
}

/** A private role is found only when `viewerUserId` is the candidate it belongs to. */
export async function loadRole(
  id: number,
  viewerUserId: number | null,
): Promise<RoleDetail | null> {
  const [row] = await getDb()
    .select({
      id: roles.id,
      companyId: roles.companyId,
      companyName: companies.name,
      provider: roles.provider,
      ownerUserId: roles.ownerUserId,
      title: roles.title,
      department: roles.department,
      employmentType: roles.employmentType,
      engagement: roles.engagement,
      contractMonths: roles.contractMonths,
      isRemote: roles.isRemote,
      indiaFit: roles.indiaFit,
      descriptionText: roles.descriptionText,
      applyUrl: roles.applyUrl,
      postedAt: roles.postedAt,
      payMin: roles.payMin,
      payMax: roles.payMax,
      payCurrency: roles.payCurrency,
      payInterval: roles.payInterval,
      firstSeenAt: roles.firstSeenAt,
      lastSeenAt: roles.lastSeenAt,
      closedAt: roles.closedAt,
      duplicateOfRoleId: roles.duplicateOfRoleId,
    })
    .from(roles)
    .innerJoin(companies, eq(companies.id, roles.companyId))
    .where(
      and(
        eq(roles.id, id),
        isNull(companies.deletedAt),
        viewerUserId === null
          ? isNull(roles.ownerUserId)
          : or(isNull(roles.ownerUserId), eq(roles.ownerUserId, viewerUserId)),
      ),
    )
    .limit(1);
  if (!row) return null;
  const others = await getDb()
    .select({ id: roles.id, applyUrl: roles.applyUrl })
    .from(roles)
    .where(and(eq(roles.duplicateOfRoleId, id), isNull(roles.closedAt)))
    .orderBy(asc(roles.id))
    .limit(50);
  const places = await loadLocations([id, ...others.map((other) => other.id)]);
  const { payMin, payMax, payCurrency, payInterval, ownerUserId, ...rest } = row;
  const isPrivate = ownerUserId !== null;
  const ownPages = await getDb()
    .select({ name: roleLocations.name, applyUrl: roleLocations.applyUrl })
    .from(roleLocations)
    .where(
      and(
        eq(roleLocations.roleId, id),
        isNull(roleLocations.deletedAt),
        isNotNull(roleLocations.applyUrl),
      ),
    )
    .orderBy(asc(roleLocations.position));
  return {
    ...rest,
    isPrivate,
    isDirect: row.provider === 'direct',
    indiaFit: isPrivate ? fitOf(places.get(id) ?? [], row.isRemote) : row.indiaFit,
    pay: payOf({ payMin, payMax, payCurrency, payInterval }),
    isOpen: row.closedAt === null,
    locations: places.get(id) ?? [],
    otherPostings: [
      ...ownPages.map((page) => ({ id, locations: [page.name], applyUrl: page.applyUrl ?? '' })),
      ...others.map((other) => ({
        id: other.id,
        locations: (places.get(other.id) ?? []).map((place) => place.name),
        applyUrl: other.applyUrl,
      })),
    ],
  };
}

/** What `india_fit` would say of a private role, whose stored value only keeps it out of matching. */
const fitOf = (places: PlacedLocation[], isRemote: boolean | null): IndiaFit =>
  detectIndiaFit({ locations: places.map((place) => place.name), countryCode: null, isRemote })
    .indiaFit;

/** The jobs this candidate added and has not removed, as matching needs them. */
export async function loadAddedRoles(
  ownerUserId: number,
  tx: DbOrTx = getDb(),
): Promise<MatchableRole[]> {
  const rows = await tx
    .select()
    .from(roles)
    .where(
      and(eq(roles.ownerUserId, ownerUserId), eq(roles.provider, 'added'), isNull(roles.closedAt)),
    )
    .orderBy(asc(roles.id))
    .limit(1000);
  const places = await loadLocations(
    rows.map((row) => row.id),
    tx,
  );
  return rows.map((row) => {
    const own = places.get(row.id) ?? [];
    const fit = fitOf(own, row.isRemote);
    return {
      id: row.id,
      companyId: row.companyId,
      title: row.title,
      department: row.department,
      employmentType: row.employmentType,
      engagement: row.engagement,
      contractMonths: row.contractMonths,
      descriptionText: row.descriptionText,
      contentHash: row.contentHash,
      postedAt: row.postedAt,
      pay: payOf(row),
      indiaCities: [...new Set(own.flatMap((place) => place.indiaCity ?? []))].sort(),
      isInIndia: fit === 'india' || fit === 'remote_india',
      isRemoteIndia: fit === 'remote_india',
      isRemoteUnclear: fit === 'remote_unclear',
      namedPlaces: own.map((place) => place.name),
      placesAbroad: own.flatMap((place) => (place.isIndia ? [] : [place.name])),
    };
  });
}

/** Keep a candidate's own role, or bring the one with the same `externalId` up to date and open it. */
export async function writePrivateRole(
  tx: DbOrTx,
  input: {
    ownerUserId: number;
    companyId: number;
    provider: 'added' | 'direct';
    role: PreparedRole;
    /** The row to bring up to date, when it is known. */
    sameAs?: number | null;
    now: Date;
  },
): Promise<{ id: number; created: boolean }> {
  const { ownerUserId, companyId, provider, role, now } = input;
  const values = { ...columns(role), indiaFit: 'elsewhere' as const };
  const [before] = await tx
    .select({ id: roles.id })
    .from(roles)
    .where(
      and(
        eq(roles.ownerUserId, ownerUserId),
        eq(roles.provider, provider),
        input.sameAs ? eq(roles.id, input.sameAs) : eq(roles.externalId, role.externalId),
      ),
    )
    .limit(1)
    .for('update');
  if (before) {
    await tx
      .update(roles)
      .set({ ...values, companyId, lastSeenAt: now, closedAt: null, updatedAt: now })
      .where(eq(roles.id, before.id));
    await replaceLocations(tx, before.id, role.placed, now, false);
    return { id: before.id, created: false };
  }
  const [row] = await tx
    .insert(roles)
    .values({
      ownerUserId,
      companyId,
      provider,
      externalId: role.externalId,
      ...values,
      firstSeenAt: now,
      lastSeenAt: now,
    })
    .returning({ id: roles.id });
  if (!row) throw new Error('Role row was not created.');
  await replaceLocations(tx, row.id, role.placed, now, true);
  return { id: row.id, created: true };
}

/**
 * The candidate's own row for this job, removed or not: the same title at the same company,
 * with the same link or the same words.
 */
export async function findAddedRole(
  tx: DbOrTx,
  ownerUserId: number,
  job: { companyId: number; title: string; applyUrl: string; descriptionText: string },
): Promise<number | null> {
  const [row] = await tx
    .select({ id: roles.id })
    .from(roles)
    .where(
      and(
        eq(roles.ownerUserId, ownerUserId),
        eq(roles.provider, 'added'),
        eq(roles.companyId, job.companyId),
        sql`lower(${roles.title}) = lower(${job.title})`,
        or(
          job.applyUrl ? eq(roles.applyUrl, job.applyUrl) : undefined,
          // Two without a text are one job only when neither has a link that tells them apart.
          job.descriptionText || !job.applyUrl
            ? sql`md5(${roles.descriptionText}) = md5(${job.descriptionText})`
            : undefined,
        ),
      ),
    )
    .orderBy(asc(roles.id))
    .limit(1);
  return row?.id ?? null;
}

export async function countAddedRoles(tx: DbOrTx, ownerUserId: number): Promise<number> {
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(roles)
    .where(
      and(eq(roles.ownerUserId, ownerUserId), eq(roles.provider, 'added'), isNull(roles.closedAt)),
    );
  return row?.n ?? 0;
}

/** Take a job the candidate added off their lists. False: it is not theirs, or not an added one. */
export async function closeAddedRole(
  ownerUserId: number,
  roleId: number,
  now: Date,
): Promise<boolean> {
  const rows = await getDb()
    .update(roles)
    .set({ closedAt: now, updatedAt: now })
    .where(
      and(eq(roles.id, roleId), eq(roles.ownerUserId, ownerUserId), eq(roles.provider, 'added')),
    )
    .returning({ id: roles.id });
  return rows.length > 0;
}

export interface ApplyPlace {
  roleId: number;
  companyId: number;
  provider: RoleProvider;
  /** Its id on the board it was read from. */
  externalId: string;
  applyUrl: string;
  isOwn: boolean;
  /** What the posting says, as far as its first line: enough to tell a job with no post. */
  opening: string;
}

/** Where each of these open jobs is applied for. Another person's own jobs are left out. */
export async function loadApplyPlaces(userId: number, roleIds: number[]): Promise<ApplyPlace[]> {
  if (roleIds.length === 0) return [];
  return getDb()
    .select({
      roleId: roles.id,
      companyId: roles.companyId,
      provider: roles.provider,
      externalId: roles.externalId,
      applyUrl: roles.applyUrl,
      isOwn: sql<boolean>`${roles.ownerUserId} IS NOT NULL`,
      opening: sql<string>`left(${roles.descriptionText}, 160)`,
    })
    .from(roles)
    .innerJoin(companies, eq(companies.id, roles.companyId))
    .where(
      and(
        inArray(roles.id, roleIds),
        isNull(roles.closedAt),
        isNull(companies.deletedAt),
        or(isNull(roles.ownerUserId), eq(roles.ownerUserId, userId)),
      ),
    );
}

/** The shared open role a link leads to, by its board's id or by the link itself. */
export async function findSharedRole(by: {
  board?: { provider: RoleProvider; token: string; externalId: string };
  applyUrl?: string;
}): Promise<number | null> {
  const { board, applyUrl } = by;
  const [row] = await getDb()
    .select({ id: roles.id, duplicateOf: roles.duplicateOfRoleId })
    .from(roles)
    .innerJoin(companies, eq(companies.id, roles.companyId))
    .where(
      and(
        isNull(roles.ownerUserId),
        isNull(roles.closedAt),
        isNull(companies.deletedAt),
        or(
          board
            ? and(
                eq(roles.provider, board.provider),
                eq(roles.externalId, board.externalId),
                sql`lower(${companies.boardToken}) = ${board.token.toLowerCase()}`,
              )
            : undefined,
          applyUrl ? eq(roles.applyUrl, applyUrl) : undefined,
        ),
      ),
    )
    .orderBy(asc(roles.id))
    .limit(1);
  return row ? (row.duplicateOf ?? row.id) : null;
}

/**
 * Open roles worth scoring for a candidate in India, one per group of identical postings,
 * in id order after `afterId`. A group counts when any of its postings is in India,
 * remote in India, or remote with no country named.
 */
export async function loadMatchableRoles(afterId: number, limit: number): Promise<MatchableRole[]> {
  return loadForMatching(sql`
    WHERE r.closed_at IS NULL AND r.duplicate_of_role_id IS NULL AND r.id > ${afterId}
      AND r.owner_user_id IS NULL
      AND (g.is_in_india OR g.is_remote_unclear)
    ORDER BY r.id
    LIMIT ${limit}`);
}

/** These open roles as matching reads them, wherever in the world they are. */
export async function loadSharedRolesById(
  ids: number[],
  { withPlacesAbroad = false }: { withPlacesAbroad?: boolean } = {},
): Promise<MatchableRole[]> {
  if (ids.length === 0) return [];
  return loadForMatching(
    sql`
    WHERE r.id = ANY(${sql.param(ids)}::int[]) AND r.closed_at IS NULL
      AND r.duplicate_of_role_id IS NULL AND r.owner_user_id IS NULL AND r.provider <> 'direct'
    ORDER BY r.id`,
    withPlacesAbroad,
  );
}

/** Title and text of these open jobs, by id. */
export async function loadPostingTexts(
  ids: number[],
): Promise<{ id: number; title: string; text: string }[]> {
  const { rows } = await getDb().execute<{ id: number; title: string; text: string }>(sql`
    SELECT id, title, description_text AS text FROM roles
    WHERE id = ANY(${sql.param(ids)}::int[]) AND closed_at IS NULL ORDER BY id`);
  return rows;
}

/** `withPlacesAbroad`: only for somebody who asked for one, so that nobody else pays for it. */
async function loadForMatching(which: SQL, withPlacesAbroad = false): Promise<MatchableRole[]> {
  const abroad = withPlacesAbroad
    ? sql`, (SELECT array_agg(DISTINCT l.name ORDER BY l.name) FROM role_locations l
         INNER JOIN roles lm ON lm.id = l.role_id
        WHERE (lm.id = r.id OR lm.duplicate_of_role_id = r.id)
          AND lm.closed_at IS NULL AND l.deleted_at IS NULL AND NOT l.is_india) AS abroad`
    : sql``;
  const result = await getDb().execute<{
    id: number;
    company_id: number;
    title: string;
    department: string | null;
    employment_type: string | null;
    engagement: Engagement | null;
    contract_months: number | null;
    description_text: string;
    content_hash: string;
    posted_at: Date | null;
    pay_min: number | null;
    pay_max: number | null;
    pay_currency: string | null;
    pay_interval: RolePayInterval | null;
    india_cities: string[] | null;
    is_in_india: boolean;
    is_remote_india: boolean;
    is_remote_unclear: boolean;
    places: string[] | null;
    abroad?: string[] | null;
  }>(sql`
    SELECT r.id, r.company_id, r.title, r.department, r.employment_type, r.engagement,
           r.contract_months, r.description_text,
           r.content_hash, r.posted_at, r.pay_min, r.pay_max, r.pay_currency, r.pay_interval,
           g.india_cities, g.is_in_india, g.is_remote_india, g.is_remote_unclear,
           -- Named only for a role that is nowhere near India: the others go by their cities.
           CASE WHEN g.is_in_india OR g.is_remote_unclear THEN NULL ELSE coalesce(
             (SELECT array_agg(l.name ORDER BY l.position) FROM role_locations l
               WHERE l.role_id = r.id AND l.deleted_at IS NULL), '{}') END AS places
           ${abroad}
    FROM roles r
    INNER JOIN companies c ON c.id = r.company_id AND c.deleted_at IS NULL
    CROSS JOIN LATERAL (
      SELECT
        bool_or(m.india_fit IN ('india', 'remote_india')) AS is_in_india,
        bool_or(m.india_fit = 'remote_india') AS is_remote_india,
        bool_or(m.india_fit = 'remote_unclear') AS is_remote_unclear,
        (SELECT array_agg(DISTINCT l.india_city ORDER BY l.india_city)
           FROM role_locations l
           INNER JOIN roles lm ON lm.id = l.role_id
          WHERE (lm.id = r.id OR lm.duplicate_of_role_id = r.id)
            AND lm.closed_at IS NULL AND l.deleted_at IS NULL AND l.india_city IS NOT NULL
        ) AS india_cities
      FROM roles m
      WHERE (m.id = r.id OR m.duplicate_of_role_id = r.id) AND m.closed_at IS NULL
    ) g
    ${which}`);
  return result.rows.map((row) => ({
    id: row.id,
    companyId: row.company_id,
    title: row.title,
    department: row.department,
    employmentType: row.employment_type,
    engagement: row.engagement,
    contractMonths: row.contract_months,
    descriptionText: row.description_text,
    contentHash: row.content_hash,
    postedAt: row.posted_at ? new Date(row.posted_at) : null,
    pay: payOf({
      payMin: row.pay_min,
      payMax: row.pay_max,
      payCurrency: row.pay_currency,
      payInterval: row.pay_interval,
    }),
    indiaCities: row.india_cities ?? [],
    isInIndia: row.is_in_india,
    isRemoteIndia: row.is_remote_india,
    isRemoteUnclear: row.is_remote_unclear,
    ...(row.places ? { namedPlaces: row.places } : {}),
    ...(row.abroad ? { placesAbroad: row.abroad } : {}),
  }));
}

// ---------------------------------------------------------------------------
// Roles posted on Rolish (Phase 5). Additive: nothing above depends on these.
// ---------------------------------------------------------------------------

export interface PostedRoleRow {
  id: number;
  externalId: string;
  closedAt: Date | null;
  postedAt: Date | null;
}

/** One role of a company by its id on the source it came from. */
export async function findRoleByExternalId(
  tx: DbOrTx,
  companyId: number,
  provider: RoleProvider,
  externalId: string,
): Promise<PostedRoleRow | null> {
  const [row] = await tx
    .select({
      id: roles.id,
      externalId: roles.externalId,
      closedAt: roles.closedAt,
      postedAt: roles.postedAt,
    })
    .from(roles)
    .where(
      and(
        eq(roles.companyId, companyId),
        eq(roles.provider, provider),
        eq(roles.externalId, externalId),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function findRoleOfProvider(
  tx: DbOrTx,
  companyId: number,
  provider: RoleProvider,
  roleId: number,
): Promise<PostedRoleRow | null> {
  const [row] = await tx
    .select({
      id: roles.id,
      externalId: roles.externalId,
      closedAt: roles.closedAt,
      postedAt: roles.postedAt,
    })
    .from(roles)
    .where(and(eq(roles.id, roleId), eq(roles.companyId, companyId), eq(roles.provider, provider)))
    .limit(1)
    .for('update');
  return row ?? null;
}

/** Close or reopen one role, then regroup the company's identical postings. */
export async function setRoleClosedAt(
  tx: DbOrTx,
  companyId: number,
  roleId: number,
  closedAt: Date | null,
  now: Date,
): Promise<void> {
  await tx
    .update(roles)
    .set({ closedAt, missedSyncCount: 0, lastSeenAt: closedAt ? undefined : now, updatedAt: now })
    .where(and(eq(roles.id, roleId), eq(roles.companyId, companyId)));
  await regroupDuplicates(tx, companyId, now);
}
