import { registerJobHandler, registeredHandlers } from '@/lib/jobs/worker';
import { HIRING_INTAKE_JOB, runIntakeSweep } from './intake';
import { lapseWorkEmails } from './verify';

/** Background work for the hiring side. Imported once by the worker. Safe to run twice. */

if (!registeredHandlers()[HIRING_INTAKE_JOB]) {
  registerJobHandler(
    HIRING_INTAKE_JOB,
    async () => {
      // First end the checks that have run out, so nothing is taken in on the strength of one.
      await lapseWorkEmails();
      await runIntakeSweep();
    },
    { timeoutMs: 60_000 },
  );
}
