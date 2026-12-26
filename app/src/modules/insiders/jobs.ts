import { registeredHandlers, registerJobHandler } from '@/lib/jobs/worker';
import { INSIDER_UPKEEP_JOB } from './index';
import { runInsiderUpkeep } from './upkeep';

/** Background work for insider sessions. Imported once by the worker, which books it on a timer. */
if (!registeredHandlers()[INSIDER_UPKEEP_JOB]) {
  registerJobHandler(INSIDER_UPKEEP_JOB, async () => void (await runInsiderUpkeep()), {
    timeoutMs: 120_000,
  });
}
