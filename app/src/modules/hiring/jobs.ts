import { z } from 'zod';
import { registerJobHandler, registeredHandlers } from '@/lib/jobs/worker';
import { registerStaffQueue } from '@/modules/staff';
import { COMPANY_HELD_HIRING_JOB } from '@/modules/companies';
import { HIRING_ALERTS_JOB, runHiringAlerts } from './alerts';
import { sendHeldStageNotice, STAGE_NOTICE_JOB } from './applications';
import {
  HIRING_DECISION_JOB,
  sendDecisionNotice,
  tellHoldOfWaitingCompany,
} from './decision-notices';
import { HIRING_INTAKE_JOB, runIntakeSweep } from './intake';
import { companiesQueue, heldCompaniesQueue } from './review';
import { lapseWorkEmails } from './verify';

/** Background work for the hiring side. Imported once by the worker. Safe to run twice. */

/** Staff are told when something waits here (see `@/modules/staff`). */
registerStaffQueue(companiesQueue);
registerStaffQueue(heldCompaniesQueue);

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

if (!registeredHandlers()[HIRING_ALERTS_JOB]) {
  registerJobHandler(HIRING_ALERTS_JOB, async () => void (await runHiringAlerts()), {
    timeoutMs: 120_000,
  });
}

if (!registeredHandlers()[STAGE_NOTICE_JOB]) {
  registerJobHandler(
    STAGE_NOTICE_JOB,
    async (payload) => {
      const { eventId } = z.object({ eventId: z.number().int().positive() }).parse(payload);
      await sendHeldStageNotice(eventId);
    },
    { timeoutMs: 60_000 },
  );
}

if (!registeredHandlers()[HIRING_DECISION_JOB]) {
  registerJobHandler(HIRING_DECISION_JOB, sendDecisionNotice, { timeoutMs: 60_000 });
}

if (!registeredHandlers()[COMPANY_HELD_HIRING_JOB]) {
  registerJobHandler(
    COMPANY_HELD_HIRING_JOB,
    async (payload) => {
      const { companyId } = z.object({ companyId: z.number().int().positive() }).parse(payload);
      await tellHoldOfWaitingCompany(companyId);
    },
    { timeoutMs: 60_000 },
  );
}
