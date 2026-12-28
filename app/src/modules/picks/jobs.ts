import { registeredHandlers, registerJobHandler } from '@/lib/jobs/worker';
import { MORNING_PICKS_JOB, runMorningPicks } from './index';

/** The morning email. Imported once by the worker, which books it on a timer. */
if (!registeredHandlers()[MORNING_PICKS_JOB]) {
  registerJobHandler(MORNING_PICKS_JOB, async () => void (await runMorningPicks()), {
    timeoutMs: 4 * 60_000,
  });
}
