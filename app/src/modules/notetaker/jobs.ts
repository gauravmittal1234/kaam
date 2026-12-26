import { z } from 'zod';
import { registeredHandlers, registerJobHandler } from '@/lib/jobs/worker';
import { registerStaffQueue } from '@/modules/staff';
import { NOTETAKER_SUMMARY_JOB, NOTETAKER_TRANSCRIBE_JOB, NOTETAKER_UPKEEP_JOB } from './job-kinds';
import { runSummary } from './summarise';
import { runTranscription } from './transcribe';
import { overdueAudioQueue, runNotetakerUpkeep } from './upkeep';

/** Background work for interview notes. Imported once by the worker. */
const payloadSchema = z.object({ sessionId: z.number().int().positive() });

registerStaffQueue(overdueAudioQueue);
if (!registeredHandlers()[NOTETAKER_TRANSCRIBE_JOB]) {
  registerJobHandler(
    NOTETAKER_TRANSCRIBE_JOB,
    async (payload, { signal }) =>
      runTranscription(payloadSchema.parse(payload).sessionId, { signal }),
    { timeoutMs: 12 * 60_000 },
  );
  registerJobHandler(
    NOTETAKER_SUMMARY_JOB,
    async (payload) => runSummary(payloadSchema.parse(payload).sessionId),
    // Two calls of up to three minutes each, and one more try at both.
    { timeoutMs: 13 * 60_000 },
  );
  registerJobHandler(NOTETAKER_UPKEEP_JOB, async () => runNotetakerUpkeep(), {
    timeoutMs: 5 * 60_000,
  });
}
