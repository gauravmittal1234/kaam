import { registerJobHandler, registeredHandlers } from '@/lib/jobs/worker';
import { HIRING_INTAKE_JOB, runIntakeSweep } from './intake';

/** Background work for the hiring side. Imported once by the worker. Safe to run twice. */

if (!registeredHandlers()[HIRING_INTAKE_JOB]) {
  registerJobHandler(HIRING_INTAKE_JOB, async () => void (await runIntakeSweep()), {
    timeoutMs: 60_000,
  });
}
