import { z } from 'zod';
import { registeredHandlers, registerJobHandler } from '@/lib/jobs/worker';
import { registerStaffQueue } from '@/modules/staff';
import { SPOKEN_UPKEEP_JOB } from './index';
import { TRIES } from './questions';
import { SPOKEN_WRITE_JOB } from './sets';
import { overdueSoundQueue, runSpokenUpkeep } from './upkeep';
import { writeUp } from './write';

/** Background work for spoken answers. Imported once by the worker. */
const payloadSchema = z.object({ setId: z.number().int().positive() });

registerStaffQueue(overdueSoundQueue);
if (!registeredHandlers()[SPOKEN_WRITE_JOB]) {
  registerJobHandler(
    SPOKEN_WRITE_JOB,
    async (payload, { attempt, signal }) =>
      writeUp(payloadSchema.parse(payload).setId, { isLastTry: attempt >= TRIES, signal }),
    // One call to hear, with its own tries, and one to write.
    { timeoutMs: 12 * 60_000 },
  );
  registerJobHandler(SPOKEN_UPKEEP_JOB, () => runSpokenUpkeep(), { timeoutMs: 5 * 60_000 });
}
