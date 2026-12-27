import { z } from 'zod';
import { registeredHandlers, registerJobHandler } from '@/lib/jobs/worker';
import { COMPANY_HELD_INSIDERS_JOB } from '@/modules/companies';
import { registerStaffQueue } from '@/modules/staff';
import { cancelSessionsOfHeldCompany } from './hold';
import { INSIDER_UPKEEP_JOB, insiderReportsQueue, waitingSessionsQueue } from './index';
import { checkPayment } from './booking';
import { CHECK_PAYMENT_JOB } from './payment-news';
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

if (!registeredHandlers()[CHECK_PAYMENT_JOB]) {
  registerJobHandler(CHECK_PAYMENT_JOB, async (payload) => {
    const { sessionId } = z.object({ sessionId: z.number().int().positive() }).parse(payload);
    await checkPayment(sessionId);
  });
}

if (!registeredHandlers()[COMPANY_HELD_INSIDERS_JOB]) {
  registerJobHandler(
    COMPANY_HELD_INSIDERS_JOB,
    async (payload) => {
      const { companyId } = z.object({ companyId: z.number().int().positive() }).parse(payload);
      await cancelSessionsOfHeldCompany(companyId);
    },
    { timeoutMs: 4 * 60_000 },
  );
}
