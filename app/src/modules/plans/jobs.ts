import { z } from 'zod';
import { registeredHandlers, registerJobHandler } from '@/lib/jobs/worker';
import { paymentProblemsQueue } from '@/modules/payment-problems';
import { registerStaffQueue } from '@/modules/staff';
import { PLANS_UPKEEP_JOB, passRefundsQueue } from './index';
import { CHECK_PASS_JOB, checkPass } from './passes';
import { runPlansUpkeep } from './upkeep';

/** Background work for passes. Imported once by the worker, which books it on a timer. */

registerStaffQueue(passRefundsQueue);
registerStaffQueue(paymentProblemsQueue);

if (!registeredHandlers()[PLANS_UPKEEP_JOB]) {
  registerJobHandler(PLANS_UPKEEP_JOB, async () => void (await runPlansUpkeep()), {
    timeoutMs: 120_000,
  });
}

if (!registeredHandlers()[CHECK_PASS_JOB]) {
  registerJobHandler(CHECK_PASS_JOB, async (payload) => {
    const { passId } = z.object({ passId: z.number().int().positive() }).parse(payload);
    await checkPass(passId);
  });
}
