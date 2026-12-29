import { z } from 'zod';
import { registerJobHandler, registeredHandlers } from '@/lib/jobs/worker';
import { runCompanyPeopleUpkeep } from './company-people';
import {
  PEOPLE_UPKEEP_JOB,
  PITCH_GENERATE_JOB,
  PITCH_PREPARE_JOB,
  PITCH_RECHECK_JOB,
} from './index';
import { runPitchPrepare } from './own/prepare';
import { runPitchGeneration, runPitchRecheck } from './pipeline';

/** Background work for pitches. Imported once by the worker. */

/** Research (up to a minute), one drafting call and up to three check passes. */
const GENERATE_TIMEOUT_MS = 14 * 60 * 1000;
/** The same reading and look-up of people, and nothing written. */
const PREPARE_TIMEOUT_MS = 4 * 60 * 1000;
const RECHECK_TIMEOUT_MS = 6 * 60 * 1000;

const payloadSchema = z.object({
  pitchId: z.number().int().positive(),
  runId: z.number().int().positive(),
});

if (!registeredHandlers()[PITCH_GENERATE_JOB]) {
  registerJobHandler(
    PITCH_GENERATE_JOB,
    async (payload, job) => {
      const { pitchId, runId } = payloadSchema.parse(payload);
      await runPitchGeneration(pitchId, runId, { signal: job.signal });
    },
    { timeoutMs: GENERATE_TIMEOUT_MS },
  );
}

if (!registeredHandlers()[PITCH_PREPARE_JOB]) {
  registerJobHandler(
    PITCH_PREPARE_JOB,
    async (payload, job) => {
      const { pitchId, runId } = payloadSchema.parse(payload);
      await runPitchPrepare(pitchId, runId, { signal: job.signal });
    },
    { timeoutMs: PREPARE_TIMEOUT_MS },
  );
}

if (!registeredHandlers()[PITCH_RECHECK_JOB]) {
  registerJobHandler(
    PITCH_RECHECK_JOB,
    async (payload, job) => {
      const { pitchId, runId } = payloadSchema.parse(payload);
      await runPitchRecheck(pitchId, runId, { signal: job.signal });
    },
    { timeoutMs: RECHECK_TIMEOUT_MS },
  );
}

if (!registeredHandlers()[PEOPLE_UPKEEP_JOB]) {
  registerJobHandler(PEOPLE_UPKEEP_JOB, async () => void (await runCompanyPeopleUpkeep()), {
    timeoutMs: 60_000,
  });
}
