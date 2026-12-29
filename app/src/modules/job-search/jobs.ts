import { registeredHandlers, registerJobHandler } from '@/lib/jobs/worker';
import { readNewPostings } from './facts';
import { JOB_MAIL_JOB, READ_POSTINGS_JOB } from './index';
import { runJobMail } from './mail';

/** Imported once by the worker, which books both on a timer. */
if (!registeredHandlers()[READ_POSTINGS_JOB]) {
  registerJobHandler(
    READ_POSTINGS_JOB,
    async (_payload, job) => void (await readNewPostings({ signal: job.signal })),
    { timeoutMs: 4 * 60_000 },
  );
}
if (!registeredHandlers()[JOB_MAIL_JOB]) {
  registerJobHandler(JOB_MAIL_JOB, async () => void (await runJobMail()), {
    timeoutMs: 4 * 60_000,
  });
}
