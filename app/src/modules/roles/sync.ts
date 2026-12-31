import { createHash } from 'node:crypto';
import { z } from 'zod';
import { getDb } from '@/lib/db';
import { errors } from '@/lib/errors';
import { hasOwnHosts } from '@/lib/job-boards';
import { getLogger } from '@/lib/logger';
import { quoted, signsIn } from '@/lib/posting-signs';
import { isPlainHttpsLink } from '@/lib/web-link';
import { getCompany } from '@/modules/companies';
import { JobFeedError, type FeedRole } from '@/ports/job-feed';
import { getPorts } from '@/ports/registry';
import { detectEngagement, type StatedEngagement } from './engagement';
import { detectIndiaFit } from './location';
import {
  applyPostings,
  applyUnchanged,
  finishSyncRun,
  loadBoardStamp,
  loadBoardStop,
  loadListHashes,
  lockCompanyRoles,
  saveBoardStamp,
  saveBoardStop,
  saveRefusedPostings,
  startSyncRun,
  type PreparedRole,
  type RefusedPosting,
} from './queries';
import type { SyncResult } from './types';

/** Reading one company's public job board into the roles table. */

/**
 * Raise it when a posting is read, placed or refused differently, here or in an adapter: a board
 * that says "unchanged" is then read in full once more.
 */
export const READING_RULES = 1;

/** Postings that ask for money or papers are not shown to anybody. */
function refuseScams(roles: FeedRole[]): { kept: FeedRole[]; refused: RefusedPosting[] } {
  const refused: RefusedPosting[] = [];
  const kept = roles.filter((role) => {
    const [sign] = signsIn(role.descriptionText);
    if (!sign) return true;
    refused.push({
      externalId: role.externalId,
      title: role.title,
      reason: sign.kind,
      quote: quoted(sign.line),
      listHash: role.listHash ?? null,
    });
    return false;
  });
  return { kept, refused };
}

/** What a candidate would read. Dates the board touches on every edit are left out. */
function contentHash(role: FeedRole, stated: StatedEngagement): string {
  // Added only when it says something the fields below do not, so the hashes of the many
  // roles stored before this existed still hold.
  const isExtra =
    role.engagement !== undefined || (stated.engagement ?? 'full_time') !== 'full_time';
  return createHash('sha256')
    .update(
      JSON.stringify([
        role.title,
        role.department,
        role.employmentType,
        role.isRemote,
        role.countryCode,
        role.locations,
        role.descriptionText,
        role.applyUrl,
        role.pay,
        ...(isExtra ? [stated] : []),
        ...(role.placeLinks ? [role.placeLinks] : []),
      ]),
    )
    .digest('hex');
}

export function prepareRole(role: FeedRole): PreparedRole {
  const { indiaFit, locations } = detectIndiaFit(role);
  const stated = detectEngagement(role);
  return {
    ...role,
    ...stated,
    indiaFit,
    placed: locations,
    contentHash: contentHash(role, stated),
  };
}

/** No control characters: Postgres refuses a NUL, and none belongs in a line of text. */
const plain = (max: number) =>
  z
    .string()
    .max(max)
    .regex(/^[^\u0000-\u001f\u007f-\u009f]*$/);

/** What the roles table can hold. The adapters already aim for this; this is the last check. */
const storableSchema = z.object({
  externalId: plain(200).min(1),
  title: plain(300).min(1),
  department: plain(200).nullable(),
  employmentType: plain(40).nullable(),
  applyUrl: plain(1000).refine(isPlainHttpsLink),
  placeLinks: z.record(z.string(), plain(1000).refine(isPlainHttpsLink)).optional(),
  locations: z
    .array(plain(200).min(1))
    .max(50)
    .refine((names) => new Set(names.map((name) => name.toLowerCase())).size === names.length),
  pay: z
    .object({
      min: z.number().int().min(1).max(2_147_483_647).nullable(),
      max: z.number().int().min(1).max(2_147_483_647).nullable(),
      currency: z.string().regex(/^[A-Z]{3}$/),
    })
    .refine((pay) => pay.min !== null || pay.max !== null)
    .refine((pay) => pay.min === null || pay.max === null || pay.min <= pay.max)
    .nullable(),
});

/**
 * Postings that can be stored, each id once. One odd posting is left out and counted;
 * it never costs the rest of the board. The ids of those left out are returned: they are
 * on the board, so the roles they stand for have not gone.
 */
export function storable(roles: FeedRole[]): {
  roles: FeedRole[];
  skipped: number;
  skippedIds: string[];
} {
  const seen = new Set<string>();
  const skippedIds: string[] = [];
  const kept = roles.filter((role) => {
    if (seen.has(role.externalId)) return false;
    if (!storableSchema.safeParse(role).success) {
      if (typeof role.externalId === 'string') skippedIds.push(role.externalId);
      return false;
    }
    seen.add(role.externalId);
    return true;
  });
  return { roles: kept, skipped: roles.length - kept.length, skippedIds };
}

/**
 * Read a company's board and bring its roles up to date. Safe to run again at any time.
 *
 * A board that cannot be read is recorded as a failed run and nothing else changes: a
 * failure never counts towards closing a role, and never throws, so one company's
 * trouble cannot stop the others. Only "no such company" throws.
 */
export async function syncCompanyRoles(
  companyId: number,
  options: { now?: Date; signal?: AbortSignal } = {},
): Promise<SyncResult> {
  const now = options.now ?? new Date();
  const company = await getCompany(companyId);
  if (!company?.board) throw errors.notFound('That company has no public job board.');
  const { provider, token } = company.board;
  const board = `${provider}/${token}`;
  const log = getLogger().child({ companyId, provider });
  const runId = await startSyncRun(companyId, now);
  const failed = async (error: string): Promise<SyncResult> => {
    await finishSyncRun(runId, { status: 'failed', finishedAt: options.now ?? new Date(), error });
    log.warn('roles.sync_failed', { runId, reason: error });
    return {
      status: 'failed',
      runId,
      fetched: 0,
      skipped: 0,
      created: 0,
      updated: 0,
      closed: 0,
      reopened: 0,
      changed: false,
      hasMore: false,
      error,
    };
  };

  const stop = await loadBoardStop(companyId, board);
  if (stop) return failed(stop);

  let fetched: Awaited<ReturnType<ReturnType<typeof getPorts>['jobFeed']['listRoles']>>;
  try {
    fetched = await getPorts().jobFeed.listRoles(
      { provider, boardToken: token },
      {
        signal: options.signal,
        stamp: await loadBoardStamp(companyId, board, READING_RULES, now),
        known: await loadListHashes(companyId, provider),
      },
    );
  } catch (error) {
    if (error instanceof JobFeedError) {
      if (error.kind === 'refused') {
        // An employer's own rules on its own host are about that employer alone.
        const stopsFamily = !(error.isHostRule && hasOwnHosts(provider));
        await saveBoardStop(companyId, board, { reason: error.message, stopsFamily }, now);
        log.error('roles.board_stopped', { board, reason: error.message });
      }
      return failed(error.message);
    }
    log.error('roles.sync_crashed', { runId, err: error });
    return failed('The sync stopped unexpectedly.');
  }

  try {
    const { roles: readable, ...odd } = storable(fetched.roles);
    const { kept, refused } = refuseScams(readable);
    const postings = kept.map(prepareRole);
    const skipped = fetched.skipped + odd.skipped;
    const unchangedIds = fetched.unchangedIds ?? [];
    // A read that kept nothing and could not read some is a feed that changed shape, not a
    // board that emptied: nothing is counted as missing.
    const isOdd = readable.length + unchangedIds.length === 0 && skipped > 0;
    const isWhole = !isOdd && !fetched.isIncomplete;
    const counts = await getDb().transaction(async (tx) => {
      await lockCompanyRoles(tx, companyId);
      const applied = fetched.isUnchanged
        ? await applyUnchanged(tx, { companyId, provider, now })
        : await applyPostings(tx, {
            companyId,
            provider,
            postings,
            now,
            closeMissing: isWhole,
            stillOnBoard: [
              ...(fetched.skippedIds ?? []),
              ...(fetched.pendingIds ?? []),
              ...odd.skippedIds,
            ],
            unchanged: unchangedIds,
            refused: refused.map((posting) => posting.externalId),
          });
      if (!fetched.isUnchanged) {
        await saveRefusedPostings(tx, {
          companyId,
          provider,
          refused,
          readIds: readable.map((role) => role.externalId),
          now,
        });
        await saveBoardStamp(tx, companyId, {
          board,
          rules: READING_RULES,
          stamp: isWhole ? (fetched.stamp ?? null) : null,
          now,
        });
      }
      await finishSyncRun(
        runId,
        {
          status: 'succeeded',
          finishedAt: options.now ?? new Date(),
          fetchedCount: postings.length + unchangedIds.length,
          skippedCount: skipped,
          newCount: applied.created,
          updatedCount: applied.updated,
          closedCount: applied.closed,
          reopenedCount: applied.reopened,
          onBoard: fetched.onBoard ?? null,
        },
        tx,
      );
      return applied;
    });
    const changed = counts.created + counts.updated + counts.closed + counts.reopened > 0;
    log.info('roles.synced', {
      runId,
      fetched: postings.length + unchangedIds.length,
      skipped,
      refused: refused.length,
      isUnchanged: fetched.isUnchanged === true,
      ...counts,
    });
    return {
      status: 'succeeded',
      runId,
      fetched: postings.length + unchangedIds.length,
      skipped,
      ...counts,
      changed,
      hasMore: !fetched.isCutShort && (fetched.pendingIds?.length ?? 0) > 0,
      error: null,
    };
  } catch (error) {
    log.error('roles.sync_crashed', { runId, err: error });
    return failed('The sync stopped unexpectedly.');
  }
}

/**
 * Add or update roles that do not come from a feed (sample data now; roles posted
 * inside the product later). Roles not in the list are left as they are.
 */
export async function importManualRoles(
  companyId: number,
  postings: FeedRole[],
  options: { now?: Date } = {},
): Promise<{ created: number; updated: number }> {
  const now = options.now ?? new Date();
  if (!(await getCompany(companyId))) throw errors.notFound('That company does not exist.');
  return getDb().transaction(async (tx) => {
    await lockCompanyRoles(tx, companyId);
    const { created, updated } = await applyPostings(tx, {
      companyId,
      provider: 'manual',
      postings: storable(postings).roles.map(prepareRole),
      now,
      closeMissing: false,
    });
    return { created, updated };
  });
}
