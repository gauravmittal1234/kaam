import { z } from 'zod';
import { enqueueUnique } from '@/lib/jobs/queue';
import { registerJobHandler, registeredHandlers } from '@/lib/jobs/worker';
import { listConfirmedCandidateIds } from '@/modules/profile';
import { ROLES_CHANGED_JOB } from '@/modules/roles';
import { RECOMPUTE_USER_JOB } from './index';
import { recomputeMatchesForUser } from './recompute';

/** Background work for matching. Imported once by the worker. */

/** Scoring is quick; the time goes on the optional AI notes for the top few. */
const RECOMPUTE_TIMEOUT_MS = 5 * 60 * 1000;

const payloadSchema = z.object({ userId: z.number().int().positive() });

if (!registeredHandlers()[RECOMPUTE_USER_JOB]) {
  registerJobHandler(
    RECOMPUTE_USER_JOB,
    async (payload, job) => {
      await recomputeMatchesForUser(payloadSchema.parse(payload).userId, { signal: job.signal });
    },
    { timeoutMs: RECOMPUTE_TIMEOUT_MS },
  );
}

if (!registeredHandlers()[ROLES_CHANGED_JOB]) {
  registerJobHandler(ROLES_CHANGED_JOB, async () => {
    for (const userId of await listConfirmedCandidateIds()) {
      await enqueueUnique(RECOMPUTE_USER_JOB, { userId });
    }
  });
}
