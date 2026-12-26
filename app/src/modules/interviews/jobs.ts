import { registeredHandlers, registerJobHandler } from '@/lib/jobs/worker';
import { INTERVIEW_UPKEEP_JOB, runInterviewUpkeep } from './index';

/** Interview reminders. Imported once by the worker, which books it on a timer. */
if (!registeredHandlers()[INTERVIEW_UPKEEP_JOB]) {
  registerJobHandler(INTERVIEW_UPKEEP_JOB, async () => void (await runInterviewUpkeep()), {
    timeoutMs: 120_000,
  });
}
