import { z } from 'zod';
import { registerJobHandler, registeredHandlers } from '@/lib/jobs/worker';
import { PREP_RESEARCH_JOB, PREP_WRITE_JOB } from './index';
import { runBrief, runPrepWriting } from './pipeline';

/** Background work for interview preparation. Imported once by the worker. */

/** Four searches side by side (about a minute), then two calls to put them in order. */
const RESEARCH_TIMEOUT_MS = 9 * 60 * 1000;
/** Five writing calls side by side. */
const WRITE_TIMEOUT_MS = 6 * 60 * 1000;

const id = z.number().int().positive();

if (!registeredHandlers()[PREP_RESEARCH_JOB]) {
  registerJobHandler(
    PREP_RESEARCH_JOB,
    async (payload, job) => {
      const { briefId } = z.object({ briefId: id }).parse(payload);
      await runBrief(briefId, { signal: job.signal });
    },
    { timeoutMs: RESEARCH_TIMEOUT_MS },
  );
}

if (!registeredHandlers()[PREP_WRITE_JOB]) {
  registerJobHandler(
    PREP_WRITE_JOB,
    async (payload, job) => {
      const { prepId, briefId } = z.object({ prepId: id, briefId: id }).parse(payload);
      await runPrepWriting(prepId, briefId, { signal: job.signal });
    },
    { timeoutMs: WRITE_TIMEOUT_MS },
  );
}
