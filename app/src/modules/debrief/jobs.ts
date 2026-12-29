import { registeredHandlers, registerJobHandler } from '@/lib/jobs/worker';
import { DEBRIEF_REMIND_JOB, remindOfPromises } from './index';

/** Imported once by the worker, which books it on a timer. */
if (!registeredHandlers()[DEBRIEF_REMIND_JOB]) {
  registerJobHandler(DEBRIEF_REMIND_JOB, async () => void (await remindOfPromises()), {
    timeoutMs: 4 * 60_000,
  });
}
