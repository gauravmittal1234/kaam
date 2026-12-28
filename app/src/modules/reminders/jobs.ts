import { registeredHandlers, registerJobHandler } from '@/lib/jobs/worker';
import { REMINDERS_JOB, runReminders } from './index';

/** Imported once by the worker, which books it on a timer. */
if (!registeredHandlers()[REMINDERS_JOB]) {
  registerJobHandler(REMINDERS_JOB, async () => void (await runReminders()), {
    timeoutMs: 4 * 60_000,
  });
}
