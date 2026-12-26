import { registerJobHandler, registeredHandlers } from '@/lib/jobs/worker';
import { registerStaffQueue } from '@/modules/staff';
import {
  runWaitlistUpkeep,
  sendWaitlistMail,
  WAITLIST_MAIL_JOB,
  WAITLIST_UPKEEP_JOB,
  waitlistQueue,
} from './index';

/** Imported once by the worker, which books the upkeep on a timer. */
registerStaffQueue(waitlistQueue);
if (!registeredHandlers()[WAITLIST_MAIL_JOB]) {
  registerJobHandler(WAITLIST_MAIL_JOB, (payload) => sendWaitlistMail(payload), {
    timeoutMs: 30_000,
  });
}
if (!registeredHandlers()[WAITLIST_UPKEEP_JOB]) {
  registerJobHandler(WAITLIST_UPKEEP_JOB, async () => runWaitlistUpkeep(), { timeoutMs: 60_000 });
}
