import { registeredHandlers, registerJobHandler } from '@/lib/jobs/worker';
import { registerStaffQueue } from '@/modules/staff';
import { INSIDER_UPKEEP_JOB, insiderReportsQueue, waitingSessionsQueue } from './index';
import { runInsiderUpkeep } from './upkeep';

/** Staff are told when something waits here (see `@/modules/staff`). */
registerStaffQueue(insiderReportsQueue);
registerStaffQueue(waitingSessionsQueue);

/** Background work for insider sessions. Imported once by the worker, which books it on a timer. */
if (!registeredHandlers()[INSIDER_UPKEEP_JOB]) {
  registerJobHandler(INSIDER_UPKEEP_JOB, async () => void (await runInsiderUpkeep()), {
    timeoutMs: 120_000,
  });
}
