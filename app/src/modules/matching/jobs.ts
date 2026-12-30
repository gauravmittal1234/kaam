import { z } from 'zod';
import { enqueueUnique } from '@/lib/jobs/queue';
import { registerJobHandler, registeredHandlers } from '@/lib/jobs/worker';
import { listConfirmedCandidateIds } from '@/modules/profile';
import { readNewPostings } from '@/modules/job-search/facts';
import { ROLES_CHANGED_JOB } from '@/modules/roles';
import { hasNotesToWrite } from './explain';
import { EXPLAIN_USER_JOB, RECOMPUTE_USER_JOB } from './index';
import { explainMatchesForUser, recomputeMatchesForUser } from './recompute';

/** Background work for matching. Imported once by the worker. */

/** Scoring is quick; the time goes on the optional AI notes for the top few. */
const RECOMPUTE_TIMEOUT_MS = 5 * 60 * 1000;
/** How long the AI notes wait after a change, so that quick edits share one run. */
const NOTES_DELAY_MS = 5 * 60 * 1000;

const payloadSchema = z.object({ userId: z.number().int().positive() });

if (!registeredHandlers()[RECOMPUTE_USER_JOB]) {
  registerJobHandler(
    RECOMPUTE_USER_JOB,
    async (payload, job) => {
      const { userId } = payloadSchema.parse(payload);
      const { isFirst } = await recomputeMatchesForUser(userId, { explain: false });
      if (isFirst) {
        // Someone who has just finished onboarding is looking at the list now.
        await explainMatchesForUser(userId, { signal: job.signal });
      } else if (await hasNotesToWrite(userId)) {
        const runAt = new Date(Date.now() + NOTES_DELAY_MS);
        await enqueueUnique(EXPLAIN_USER_JOB, { userId }, { runAt });
      }
    },
    { timeoutMs: RECOMPUTE_TIMEOUT_MS },
  );
}

if (!registeredHandlers()[EXPLAIN_USER_JOB]) {
  registerJobHandler(
    EXPLAIN_USER_JOB,
    async (payload, job) => {
      await explainMatchesForUser(payloadSchema.parse(payload).userId, { signal: job.signal });
    },
    { timeoutMs: RECOMPUTE_TIMEOUT_MS },
  );
}

if (!registeredHandlers()[ROLES_CHANGED_JOB]) {
  registerJobHandler(
    ROLES_CHANGED_JOB,
    async (_payload, job) => {
      // Jobs are chosen by what their titles name: that is read first.
      await readNewPostings({ signal: job.signal });
      for (const userId of await listConfirmedCandidateIds()) {
        await enqueueUnique(RECOMPUTE_USER_JOB, { userId });
      }
    },
    { timeoutMs: RECOMPUTE_TIMEOUT_MS },
  );
}
