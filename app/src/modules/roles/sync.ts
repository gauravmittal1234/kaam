import { createHash } from 'node:crypto';
import { getDb } from '@/lib/db';
import { errors } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import { getCompany } from '@/modules/companies';
import { JobFeedError, type FeedRole } from '@/ports/job-feed';
import { getPorts } from '@/ports/registry';
import { detectIndiaFit } from './location';
import {
  applyPostings,
  finishSyncRun,
  lockCompanyRoles,
  startSyncRun,
  type PreparedRole,
} from './queries';
import type { SyncResult } from './types';

/** Reading one company's public job board into the roles table. */

/** What a candidate would read. Dates the board touches on every edit are left out. */
function contentHash(role: FeedRole): string {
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
      ]),
    )
    .digest('hex');
}

export function prepareRole(role: FeedRole): PreparedRole {
  const { indiaFit, locations } = detectIndiaFit(role);
  return { ...role, indiaFit, placed: locations, contentHash: contentHash(role) };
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
      error,
    };
  };

  let fetched: Awaited<ReturnType<ReturnType<typeof getPorts>['jobFeed']['listRoles']>>;
  try {
    fetched = await getPorts().jobFeed.listRoles(
      { provider, boardToken: token },
      { signal: options.signal },
    );
  } catch (error) {
    if (error instanceof JobFeedError) return failed(error.message);
    log.error('roles.sync_crashed', { runId, err: error });
    return failed('The sync stopped unexpectedly.');
  }

  try {
    const postings = fetched.roles.map(prepareRole);
    const counts = await getDb().transaction(async (tx) => {
      await lockCompanyRoles(tx, companyId);
      const applied = await applyPostings(tx, {
        companyId,
        provider,
        postings,
        now,
        closeMissing: true,
      });
      await finishSyncRun(
        runId,
        {
          status: 'succeeded',
          finishedAt: options.now ?? new Date(),
          fetchedCount: postings.length,
          skippedCount: fetched.skipped,
          newCount: applied.created,
          updatedCount: applied.updated,
          closedCount: applied.closed,
          reopenedCount: applied.reopened,
        },
        tx,
      );
      return applied;
    });
    const changed = counts.created + counts.updated + counts.closed + counts.reopened > 0;
    log.info('roles.synced', {
      runId,
      fetched: postings.length,
      skipped: fetched.skipped,
      ...counts,
    });
    return {
      status: 'succeeded',
      runId,
      fetched: postings.length,
      skipped: fetched.skipped,
      ...counts,
      changed,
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
      postings: postings.map(prepareRole),
      now,
      closeMissing: false,
    });
    return { created, updated };
  });
}
