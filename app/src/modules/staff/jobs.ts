import { registerJobHandler, registeredHandlers } from '@/lib/jobs/worker';
import { runStaffAlerts, STAFF_ALERTS_JOB } from './index';

/** Imported once by the worker, which books it on a timer. */
if (!registeredHandlers()[STAFF_ALERTS_JOB]) {
  registerJobHandler(STAFF_ALERTS_JOB, async () => void (await runStaffAlerts()), {
    timeoutMs: 120_000,
  });
}
