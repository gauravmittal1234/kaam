import { registerJobHandler, registeredHandlers } from '@/lib/jobs/worker';
import { lookForLogo, sweepLogos } from './find-logo';
import { COMPANY_LOGO_JOB, COMPANY_LOGOS_SWEEP_JOB } from './logos';

/** Imported once by the worker, which books the sweep on a timer. */
if (!registeredHandlers()[COMPANY_LOGO_JOB]) {
  registerJobHandler(
    COMPANY_LOGO_JOB,
    (payload, job) => lookForLogo(payload, { signal: job.signal }),
    { timeoutMs: 60_000 },
  );
}
if (!registeredHandlers()[COMPANY_LOGOS_SWEEP_JOB]) {
  registerJobHandler(COMPANY_LOGOS_SWEEP_JOB, async () => sweepLogos(), { timeoutMs: 60_000 });
}
