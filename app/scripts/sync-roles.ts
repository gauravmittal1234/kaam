import { getConfig } from '@/lib/config';
import { closeDb } from '@/lib/db';
import { getLogger } from '@/lib/logger';
import { curatedCompanies, listBoardCompanies, upsertBoardCompany } from '@/modules/companies';
import { recomputeMatchesForUser } from '@/modules/matching';
import { listConfirmedCandidateIds } from '@/modules/profile';
import { getSyncSummary, syncCompanyRoles } from '@/modules/roles';

/**
 * `npm run sync:roles`: read every curated company's public job board once, now.
 *
 * Adds the curated companies if they are missing, reads their boards one after another
 * (the feed adapter waits between boards), then works out matches again for every
 * candidate with a confirmed profile. Safe to run again at any time. The worker does
 * the same on a schedule when JOB_FEED_ADAPTER=live; this is the by-hand version.
 */
async function main(): Promise<void> {
  // Reading real boards is the point of this script, unless the environment says otherwise.
  process.env.JOB_FEED_ADAPTER ??= 'live';
  const log = getLogger();
  const adapter = getConfig().adapters.jobFeed;
  if (adapter !== 'live') log.warn('sync.not_live', { adapter });
  try {
    for (const entry of curatedCompanies()) await upsertBoardCompany(entry);
    const companies = await listBoardCompanies();
    const totals = { companies: companies.length, succeeded: 0, failed: 0, fetched: 0, skipped: 0 };
    const changes = { created: 0, updated: 0, closed: 0, reopened: 0 };
    for (const company of companies) {
      const result = await syncCompanyRoles(company.id);
      if (result.status === 'succeeded') totals.succeeded += 1;
      else totals.failed += 1;
      totals.fetched += result.fetched;
      totals.skipped += result.skipped;
      for (const key of Object.keys(changes) as (keyof typeof changes)[]) {
        changes[key] += result[key];
      }
      log.info('sync.company', {
        company: company.name,
        board: `${company.provider}/${company.token}`,
        status: result.status,
        fetched: result.fetched,
        created: result.created,
        closed: result.closed,
        ...(result.error ? { reason: result.error } : {}),
      });
    }
    const candidates = await listConfirmedCandidateIds();
    for (const userId of candidates) await recomputeMatchesForUser(userId, { explain: false });
    const summary = await getSyncSummary();
    log.info('sync.done', {
      ...totals,
      ...changes,
      openRoles: summary.openRoles,
      indiaRoles: summary.indiaRoles,
      companiesWithOpenRoles: summary.companiesWithRoles,
      candidatesRecomputed: candidates.length,
    });
    if (totals.failed > 0) process.exitCode = 1;
  } finally {
    await closeDb();
  }
}

main().catch((error: unknown) => {
  getLogger().error('sync.failed', { err: error });
  process.exitCode = 1;
});
