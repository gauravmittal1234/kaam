import { registeredHandlers, registerJobHandler } from '@/lib/jobs/worker';
import { readDueInboxes } from './inbox';
import { SITE_MAIL_JOB } from './job-kinds';

/** Background work for "Ready to apply". Imported once by the worker. */
if (!registeredHandlers()[SITE_MAIL_JOB]) {
  registerJobHandler(SITE_MAIL_JOB, async () => void (await readDueInboxes()), {
    timeoutMs: 10 * 60_000,
  });
}
