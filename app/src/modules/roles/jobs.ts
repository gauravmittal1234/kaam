import { z } from 'zod';
import { enqueueUnique } from '@/lib/jobs/queue';
import { registerJobHandler, registeredHandlers } from '@/lib/jobs/worker';
import {
  addMissingCuratedCompanies,
  listBoardCompanies,
  queueCompanyLogo,
} from '@/modules/companies';
import { ROLES_CHANGED_JOB, SCHEDULE_SYNC_JOB, SYNC_COMPANY_JOB } from './index';
import { syncCompanyRoles } from './sync';

/** Background work for roles. Imported once by the worker. */

/** How often every board is read. */
export const SYNC_EVERY_MS = 6 * 60 * 60 * 1000;
/** Gap between two companies' syncs, so boards are read one after another, unhurried. */
const STAGGER_MS = 5_000;
/** Wait before matches are worked out again. A round of 100 boards takes 8 minutes: one recompute. */
const SETTLE_MS = 10 * 60 * 1000;
const SYNC_TIMEOUT_MS = 3 * 60 * 1000;

const syncPayload = z.object({ companyId: z.number().int().positive() });

if (!registeredHandlers()[SCHEDULE_SYNC_JOB]) {
  registerJobHandler(SCHEDULE_SYNC_JOB, async () => {
    const companies = await listBoardCompanies();
    const start = Date.now();
    for (const [index, company] of companies.entries()) {
      await enqueueUnique(
        SYNC_COMPANY_JOB,
        { companyId: company.id },
        // A board that cannot be read is recorded and tried again next round, not hammered.
        { runAt: new Date(start + index * STAGGER_MS), maxAttempts: 2 },
      );
    }
    await enqueueUnique(SCHEDULE_SYNC_JOB, {}, { runAt: new Date(start + SYNC_EVERY_MS) });
  });
}

if (!registeredHandlers()[SYNC_COMPANY_JOB]) {
  registerJobHandler(
    SYNC_COMPANY_JOB,
    async (payload, job) => {
      const { companyId } = syncPayload.parse(payload);
      const result = await syncCompanyRoles(companyId, { signal: job.signal });
      if (result.changed) {
        await enqueueUnique(ROLES_CHANGED_JOB, {}, { runAt: new Date(Date.now() + SETTLE_MS) });
      }
      await queueCompanyLogo(companyId);
    },
    { timeoutMs: SYNC_TIMEOUT_MS },
  );
}

/**
 * Make sure there are companies to read and the scheduler is booked. Called when the worker
 * starts, so a new server fills its own job list. Does nothing unless the real job boards
 * are switched on, so a worker running on stand-ins never syncs.
 */
export async function ensureSyncScheduled(jobFeed: 'fake' | 'live' | 'off'): Promise<boolean> {
  if (jobFeed !== 'live') return false;
  await addMissingCuratedCompanies();
  return (await enqueueUnique(SCHEDULE_SYNC_JOB, {})) !== null;
}
