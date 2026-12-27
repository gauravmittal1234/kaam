import { z } from 'zod';
import { registerJobHandler, registeredHandlers } from '@/lib/jobs/worker';
import { COMPANY_HELD_OUTREACH_JOB } from '@/modules/companies';
import { MAILBOX_ENDED_JOB } from '@/modules/mailbox';
import { DRAFT_ATTEMPTS, OUTREACH_DRAFT_JOB, runDraft } from './drafts';
import { cancelFollowUpsOfHeldCompany } from './hold';
import { runReconnectNotice } from './reconnect';
import { checkReplies } from './replies';
import { OUTREACH_SEND_JOB, runSend } from './send';
import { OUTREACH_CHECK_JOB, OUTREACH_TICK_JOB, runTick } from './tick';
import { SEND_ATTEMPTS } from './types';

/** Background work for outreach. Imported once by the worker. Every handler is safe to run twice. */

const messagePayload = z.object({ messageId: z.number().int().positive() });
const pitchPayload = z.object({ pitchId: z.number().int().positive() });

if (!registeredHandlers()[OUTREACH_SEND_JOB]) {
  registerJobHandler(
    OUTREACH_SEND_JOB,
    async (payload, job) => {
      const { messageId } = messagePayload.parse(payload);
      await runSend(messageId, { finalAttempt: job.attempt >= SEND_ATTEMPTS });
    },
    { timeoutMs: 60_000 },
  );
}

if (!registeredHandlers()[OUTREACH_DRAFT_JOB]) {
  registerJobHandler(
    OUTREACH_DRAFT_JOB,
    async (payload, job) => {
      const { messageId } = messagePayload.parse(payload);
      await runDraft(messageId, { finalAttempt: job.attempt >= DRAFT_ATTEMPTS });
    },
    { timeoutMs: 4 * 60_000 },
  );
}

if (!registeredHandlers()[OUTREACH_CHECK_JOB]) {
  registerJobHandler(
    OUTREACH_CHECK_JOB,
    async (payload) => {
      await checkReplies(pitchPayload.parse(payload).pitchId);
    },
    { timeoutMs: 2 * 60_000 },
  );
}

if (!registeredHandlers()[COMPANY_HELD_OUTREACH_JOB]) {
  registerJobHandler(
    COMPANY_HELD_OUTREACH_JOB,
    async (payload) => {
      const { companyId } = z.object({ companyId: z.number().int().positive() }).parse(payload);
      await cancelFollowUpsOfHeldCompany(companyId);
    },
    { timeoutMs: 4 * 60_000 },
  );
}

if (!registeredHandlers()[OUTREACH_TICK_JOB]) {
  registerJobHandler(OUTREACH_TICK_JOB, async () => void (await runTick()), { timeoutMs: 60_000 });
}

if (!registeredHandlers()[MAILBOX_ENDED_JOB]) {
  registerJobHandler(
    MAILBOX_ENDED_JOB,
    async (payload) => {
      const { mailboxId } = z.object({ mailboxId: z.number().int().positive() }).parse(payload);
      await runReconnectNotice(mailboxId);
    },
    { timeoutMs: 60_000 },
  );
}
