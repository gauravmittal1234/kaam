'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { SIGN_IN_PATH } from '@/lib/auth/guards';
import { endStaffSession, requireStaff } from '@/lib/auth/staff-request';
import { errors } from '@/lib/errors';
import { declineCompany, HOLD_REASONS, holdCompany, liftCompanyHold } from '@/modules/companies';
import {
  getReportForStaff,
  platformDismissReport,
  platformRemoveMember,
  platformTakedown,
  sendReportReceipt,
  TAKEDOWN_REASONS,
} from '@/modules/groups';
import {
  getCompanyStanding,
  HELD_DECISIONS,
  letPersonBack,
  markCompanyReviewed,
  removeCompanyPerson,
  resolveHeldCompany,
} from '@/modules/hiring';
import {
  adjustSession,
  fixPayout,
  liftSuspension,
  markPayoutSentByHand,
  payInsiderNow,
  releaseHoldByStaff,
  resolveInsiderReport,
  settleSessionByStaff,
  suspendInsider,
} from '@/modules/insiders';
import { formatPaise } from '@/modules/insiders/constants';
import { retryProblem, settleByHand } from '@/modules/payment-problems';
import {
  answerRefund,
  END_REASONS,
  endFounding,
  fixPassPayment,
  formatRupees,
  type EndReason,
} from '@/modules/plans';
import { settleInvitationReport } from '@/modules/people';
import { allowPublicPage, BLOCK_REASONS, blockPublicPage } from '@/modules/public-pages';
import { tryBoardAgain } from '@/modules/stopped-boards';
import {
  deleteWaitlistByEmail,
  deleteWaitlistEntry,
  inviteFromWaitlist,
  MAX_INVITES,
  WAITLIST_KINDS,
} from '@/modules/waitlist';
import { runDecision, type StaffFormState } from './run';

/**
 * What staff can do. Each one goes through `runDecision`, which checks for staff and keeps
 * the record. The ids come from the browser; who decides never does.
 */

const id = z
  .string()
  .regex(/^[1-9]\d{0,9}$/, 'That number is not right.')
  .transform(Number)
  .refine((value) => value <= 2_147_483_647, 'That number is not right.');
const rupees = z
  .string()
  .trim()
  .regex(/^\d{1,6}$/, 'Give each amount in whole rupees.')
  .transform((value) => Number(value) * 100);

// --- companies -------------------------------------------------------------------

const company = z.object({ companyId: id });
/** With what was on the screen: its team may have changed it since. */
const seenCompany = company.extend({ name: z.string(), website: z.string() });

export async function approveCompanyAction(
  _previous: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  return runDecision(seenCompany, formData, {
    entry: ({ companyId }) => ({
      action: 'company.approve',
      subjectType: 'company',
      subjectId: companyId,
    }),
    work: async ({ companyId, name, website }) => {
      const seen = { name, website: website || null };
      return (await markCompanyReviewed(companyId, true, { seen }))
        ? `Company ${companyId} is approved.`
        : `Company ${companyId} already counts as reviewed. Nothing was changed.`;
    },
  });
}

/** A person's decision each time: nothing asks a board again by itself. */
export async function tryBoardAgainAction(
  _previous: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  return runDecision(company, formData, {
    entry: ({ companyId }) => ({
      action: 'company.try_board_again',
      subjectType: 'company',
      subjectId: companyId,
    }),
    work: async ({ companyId }) =>
      (await tryBoardAgain(companyId)) === 'queued'
        ? 'Its jobs are read again now. If it refuses, it is back here.'
        : 'It is read again once its kind of board is switched on.',
  });
}

const hold = company.extend({ reason: z.enum(HOLD_REASONS, 'Choose a reason.') });
const person = company.extend({ userId: id });

export async function holdCompanyAction(
  _previous: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  return runDecision(hold, formData, {
    needsConfirmation: true,
    entry: ({ companyId, reason }) => ({
      action: 'company.hold',
      subjectType: 'company',
      subjectId: companyId,
      detail: { reason },
    }),
    work: async ({ companyId, reason }, by) => {
      await holdCompany(companyId, { reason, by });
      return `Company ${companyId} is on hold.`;
    },
  });
}

export async function declineCompanyAction(
  _previous: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  return runDecision(company, formData, {
    needsConfirmation: true,
    entry: ({ companyId }) => ({
      action: 'company.decline',
      subjectType: 'company',
      subjectId: companyId,
    }),
    work: async ({ companyId }, by) => {
      await declineCompany(companyId, { by });
      return `Company ${companyId} is declined.`;
    },
  });
}

export async function liftHoldAction(
  _previous: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  return runDecision(company, formData, {
    entry: ({ companyId }) => ({
      action: 'company.lift_hold',
      subjectType: 'company',
      subjectId: companyId,
    }),
    work: async ({ companyId }, by) => {
      await liftCompanyHold(companyId, { by });
      return (await getCompanyStanding(companyId))?.isReviewed
        ? `The hold on company ${companyId} is lifted.`
        : `The hold on company ${companyId} is lifted. It still waits for review.`;
    },
  });
}

export async function removePersonAction(
  _previous: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  return runDecision(person, formData, {
    needsConfirmation: true,
    entry: ({ companyId, userId }) => ({
      action: 'company.remove_person',
      subjectType: 'company',
      subjectId: companyId,
      detail: { userId },
    }),
    work: async ({ companyId, userId }, by) => {
      await removeCompanyPerson({ companyId, userId }, { by });
      return `Person ${userId} no longer acts for company ${companyId}.`;
    },
  });
}

export async function letPersonBackAction(
  _previous: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  return runDecision(person, formData, {
    entry: ({ companyId, userId }) => ({
      action: 'company.let_person_back',
      subjectType: 'company',
      subjectId: companyId,
      detail: { userId },
    }),
    work: async ({ companyId, userId }, by) => {
      await letPersonBack({ companyId, userId }, { by });
      return `Person ${userId} can check a work email at company ${companyId} again.`;
    },
  });
}

const held = z.object({
  heldId: id,
  decision: z.enum(HELD_DECISIONS, 'Choose what to do with this name.'),
});
const HELD_RESULT = {
  attached: 'now has this email domain',
  created: 'was added as a separate company',
  refused: 'is unchanged; the request was refused',
} as const;

export async function resolveHeldAction(
  _previous: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  return runDecision(held, formData, {
    needsConfirmation: true,
    entry: ({ heldId, decision }) => ({
      action: `held_company.${decision}`,
      subjectType: 'held_company',
      subjectId: heldId,
    }),
    work: async ({ heldId, decision }) => {
      const { companyId } = await resolveHeldCompany(heldId, decision);
      return `Company ${companyId} ${HELD_RESULT[decision]}.`;
    },
  });
}

// --- group reports ---------------------------------------------------------------

const report = z.object({ reportId: id });
const onReport = (action: string, reportId: number, detail = {}) => ({
  action,
  subjectType: 'group_report',
  subjectId: reportId,
  detail,
});

export async function acknowledgeReportAction(
  _previous: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  return runDecision(report, formData, {
    entry: ({ reportId }) => onReport('group_report.acknowledge', reportId),
    work: async ({ reportId }, by) => {
      const { isSent } = await sendReportReceipt(reportId, by);
      if (!isSent) return `Report ${reportId} was already acknowledged. Nothing more was sent.`;
      return `Report ${reportId}: the person who reported has been told that we have it.`;
    },
  });
}

export async function dismissReportAction(
  _previous: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  return runDecision(report, formData, {
    needsConfirmation: true,
    entry: ({ reportId }) => onReport('group_report.dismiss', reportId),
    work: async ({ reportId }, by) => {
      await platformDismissReport(reportId, by);
      return `Report ${reportId} is dismissed.`;
    },
  });
}

const reason = z.enum(TAKEDOWN_REASONS, 'Choose a reason.');
const reference = z.string().trim().max(200, 'The reference can be up to 200 characters.');
const takedown = z.object({
  reportId: id,
  what: z.enum(['content', 'group'], 'Choose what to take down.'),
  reasonCode: reason,
  reference: reference.default(''),
});

export async function takeDownAction(
  _previous: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  return runDecision(takedown, formData, {
    needsConfirmation: true,
    entry: ({ reportId, what, reasonCode }) =>
      onReport('group_report.take_down', reportId, { what, reasonCode }),
    work: async (input, by) => {
      // What is taken down comes from the stored report, never from the browser.
      const stored = await getReportForStaff(input.reportId);
      const isGroup = input.what === 'group';
      if (!isGroup && (stored.targetKind === 'member' || stored.targetId === null)) {
        throw errors.validation('This report is about a member, not a post or a comment.');
      }
      const { actedWithinLimit, hoursAllowed } = await platformTakedown({
        targetKind: isGroup ? 'group' : (stored.targetKind as 'post' | 'comment'),
        targetId: isGroup ? stored.groupId : (stored.targetId as number),
        reasonCode: input.reasonCode,
        reference: input.reference || undefined,
        actorLabel: by,
        reportId: input.reportId,
        receivedAt: stored.createdAt,
      });
      return `${isGroup ? 'The group' : `The ${stored.targetKind}`} is taken down, ${
        actedWithinLimit ? 'within' : 'after'
      } the ${hoursAllowed} hours allowed.`;
    },
  });
}

const memberRemoval = z.object({
  reportId: id,
  reasonCode: reason,
  reference: reference.default(''),
});

export async function removeMemberAction(
  _previous: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  return runDecision(memberRemoval, formData, {
    needsConfirmation: true,
    entry: ({ reportId, reasonCode }) =>
      onReport('group_report.remove_member', reportId, { reasonCode }),
    work: async (input, by) => {
      await platformRemoveMember({
        reportId: input.reportId,
        reasonCode: input.reasonCode,
        reference: input.reference || undefined,
        actorLabel: by,
      });
      return 'The member is removed from the group and cannot come back.';
    },
  });
}

// --- insider sessions ------------------------------------------------------------

const settle = z.object({
  sessionId: id,
  cause: z.enum(
    ['completed', 'candidate_no_show', 'insider_no_show', 'rolish_cancelled'],
    'Choose what happened.',
  ),
});

export async function settleSessionAction(
  _previous: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  return runDecision(settle, formData, {
    needsConfirmation: true,
    entry: ({ sessionId, cause }) => ({
      action: 'insider_session.settle',
      subjectType: 'insider_session',
      subjectId: sessionId,
      detail: { cause },
    }),
    work: async ({ sessionId, cause }, by) => {
      const { refundPaise, payoutPaise } = await settleSessionByStaff(sessionId, cause, { by });
      return `Session ${sessionId} is settled: refund ${formatPaise(refundPaise)}, payout ${formatPaise(payoutPaise)}. Test entries, no money moved.`;
    },
  });
}

export async function releaseHoldAction(
  _previous: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  return runDecision(z.object({ sessionId: id }), formData, {
    needsConfirmation: true,
    entry: ({ sessionId }) => ({
      action: 'insider_session.release',
      subjectType: 'insider_session',
      subjectId: sessionId,
    }),
    work: async ({ sessionId }, by) => {
      await releaseHoldByStaff(sessionId, { by });
      return `Session ${sessionId} is let go. A payment found later goes back in full.`;
    },
  });
}

const adjust = z.object({ sessionId: id, refund: rupees, payout: rupees });

export async function adjustSessionAction(
  _previous: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  return runDecision(adjust, formData, {
    needsConfirmation: true,
    entry: ({ sessionId, refund, payout }) => ({
      action: 'insider_session.adjust',
      subjectType: 'insider_session',
      subjectId: sessionId,
      detail: { refundPaise: refund, payoutPaise: payout },
    }),
    work: async ({ sessionId, refund, payout }, by) => {
      await adjustSession(sessionId, { refundPaise: refund, payoutPaise: payout }, { by });
      return `Session ${sessionId}: refund ${formatPaise(refund)} and payout ${formatPaise(payout)} in total. Test entries, no money moved.`;
    },
  });
}

const closing = z.object({
  reportId: id,
  resolution: z.enum(['no_action', 'action_taken'], 'Choose how it ended.'),
});

export async function closeInsiderReportAction(
  _previous: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  return runDecision(closing, formData, {
    entry: ({ reportId, resolution }) => ({
      action: 'insider_report.close',
      subjectType: 'insider_report',
      subjectId: reportId,
      detail: { resolution },
    }),
    work: async ({ reportId, resolution }, by) => {
      await resolveInsiderReport(reportId, { by, resolution });
      return `Report ${reportId} is closed.`;
    },
  });
}

const suspension = z.object({ insiderId: id, reason: z.string().max(200) });

export async function suspendInsiderAction(
  _previous: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  return runDecision(suspension, formData, {
    needsConfirmation: true,
    entry: ({ insiderId }) => ({
      action: 'insider.suspend',
      subjectType: 'insider_profile',
      subjectId: insiderId,
    }),
    work: async ({ insiderId, reason: why }, by) => {
      const { cancelled } = await suspendInsider(insiderId, { by, reason: why });
      return `Insider ${insiderId} is suspended. Sessions cancelled with a full refund: ${cancelled}.`;
    },
  });
}

export async function liftSuspensionAction(
  _previous: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  return runDecision(z.object({ insiderId: id }), formData, {
    entry: ({ insiderId }) => ({
      action: 'insider.lift_suspension',
      subjectType: 'insider_profile',
      subjectId: insiderId,
    }),
    work: async ({ insiderId }, by) => {
      await liftSuspension(insiderId, { by });
      return `Insider ${insiderId} is no longer suspended.`;
    },
  });
}

// --- waitlist --------------------------------------------------------------------

const invite = z.object({
  kind: z.enum(WAITLIST_KINDS, 'Choose a group.'),
  count: z.coerce
    .number('Give a whole number.')
    .int('Give a whole number.')
    .min(1, 'Invite at least one person.')
    .max(MAX_INVITES, `Invite up to ${MAX_INVITES} people at a time.`),
});

export async function inviteWaitlistAction(
  _previous: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  return runDecision(invite, formData, {
    needsConfirmation: true,
    entry: ({ kind, count }) => ({ action: 'waitlist.invite', detail: { kind, count } }),
    work: async (input) => {
      const told = await inviteFromWaitlist(input);
      if (told === 0) return 'Nobody in that group is waiting. No email is sent.';
      return `${told} ${told === 1 ? 'person is' : 'people are'} being told by email that ${told === 1 ? 'their place is' : 'their places are'} open.`;
    },
  });
}

export async function deleteWaitlistEntryAction(
  _previous: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  return runDecision(z.object({ entryId: id }), formData, {
    needsConfirmation: true,
    entry: ({ entryId }) => ({
      action: 'waitlist.delete',
      subjectType: 'waitlist_entry',
      subjectId: entryId,
    }),
    work: async ({ entryId }) => {
      await deleteWaitlistEntry(entryId);
      return `Entry ${entryId} is deleted.`;
    },
  });
}

/** For someone who wrote to us. The address goes neither in the page's address nor on the record. */
export async function deleteWaitlistByEmailAction(
  _previous: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  const schema = z.object({ email: z.string().trim().min(3, 'Give the address.').max(320) });
  return runDecision(schema, formData, {
    needsConfirmation: true,
    entry: () => ({ action: 'waitlist.delete', detail: { found: 'by address' } }),
    work: async ({ email }) => {
      await deleteWaitlistByEmail(email);
      return 'The entry with that address is deleted.';
    },
  });
}

// --- reported invitations --------------------------------------------------------

export async function settleInvitationReportAction(
  _previous: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  return runDecision(z.object({ invitationId: id }), formData, {
    entry: ({ invitationId }) => ({
      action: 'invitation_report.settle',
      subjectType: 'invitation',
      subjectId: invitationId,
    }),
    work: async ({ invitationId }) => {
      await settleInvitationReport(invitationId);
      return `The report on invitation ${invitationId} is settled.`;
    },
  });
}

// --- leaving ---------------------------------------------------------------------

export async function staffSignOutAction(): Promise<void> {
  await requireStaff();
  await endStaffSession();
  redirect(SIGN_IN_PATH);
}

// --- pages people put on the web -------------------------------------------------

const webPage = z.object({ pageId: id });

export async function takeDownPageAction(
  _previous: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  return runDecision(
    webPage.extend({ reason: z.enum(BLOCK_REASONS, 'Choose a reason.') }),
    formData,
    {
      needsConfirmation: true,
      entry: ({ pageId, reason }) => ({
        action: 'web_page.take_down',
        subjectType: 'web_page',
        subjectId: pageId,
        detail: { reason },
      }),
      work: async ({ pageId, reason }, by) => {
        await blockPublicPage(pageId, { reason, by });
        return `Page ${pageId} is down.`;
      },
    },
  );
}

export async function allowPageAction(
  _previous: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  return runDecision(webPage, formData, {
    entry: ({ pageId }) => ({
      action: 'web_page.allow',
      subjectType: 'web_page',
      subjectId: pageId,
    }),
    work: async ({ pageId }, by) => {
      await allowPublicPage(pageId, { by });
      return `Page ${pageId} may be published again.`;
    },
  });
}

// --- paying insiders -----------------------------------------------------------------

export async function payInsiderAction(
  _previous: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  return runDecision(z.object({ userId: id }), formData, {
    needsConfirmation: true,
    entry: ({ userId }) => ({
      action: 'insider_payout.send',
      subjectType: 'user',
      subjectId: userId,
    }),
    work: ({ userId }, by) => payInsiderNow(userId, { by }),
  });
}

// --- passes ------------------------------------------------------------------------

const paise = z
  .string()
  .regex(/^\d{1,9}$/, 'That amount is not right.')
  .transform(Number);

/** Look for the money, or ask for the refund, once more. */
export async function retryPaymentAction(
  _previous: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  return runDecision(z.object({ problemId: id }), formData, {
    entry: ({ problemId }) => ({
      action: 'payment_problem.retry',
      subjectType: 'payment_problem',
      subjectId: problemId,
    }),
    work: ({ problemId }, by) =>
      retryProblem(problemId, { by, fixers: { pass: fixPassPayment, payout: fixPayout } }),
  });
}

/** Somebody saw to it in the payment dashboard, or there is nothing to see to. */
export async function settlePaymentAction(
  _previous: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  return runDecision(
    z.object({
      problemId: id,
      how: z.enum(['sent_by_hand', 'nothing_owed'], 'Choose what was done.'),
    }),
    formData,
    {
      needsConfirmation: true,
      entry: ({ problemId, how }) => ({
        action: 'payment_problem.settle',
        subjectType: 'payment_problem',
        subjectId: problemId,
        detail: { how },
      }),
      work: async ({ problemId, how }, by) => {
        await settleByHand(problemId, how, { by, markPayout: markPayoutSentByHand });
        return 'It is off the list.';
      },
    },
  );
}

export async function endFoundingAction(
  _previous: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  return runDecision(
    z.object({
      companyId: id,
      reason: z.enum(Object.keys(END_REASONS) as [EndReason, ...EndReason[]], 'Choose a reason.'),
    }),
    formData,
    {
      needsConfirmation: true,
      entry: ({ companyId, reason }) => ({
        action: 'founding.end',
        subjectType: 'company',
        subjectId: companyId,
        detail: { reason },
      }),
      work: async ({ companyId, reason }, by) => {
        await endFounding(companyId, { by, reason });
        return `The founding offer of company ${companyId} has ended.`;
      },
    },
  );
}

export async function answerRefundAction(
  _previous: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  return runDecision(
    z.object({
      passId: id,
      answer: z.enum(['whole', 'share', 'none'], 'Choose an answer.'),
      // What the page showed. The module refuses when it is another amount by now.
      wholePaise: paise,
      sharePaise: paise,
    }),
    formData,
    {
      needsConfirmation: true,
      entry: ({ passId, answer }) => ({
        action: 'plan_pass.refund',
        subjectType: 'plan_pass',
        subjectId: passId,
        detail: { answer },
      }),
      work: async ({ passId, answer, wholePaise, sharePaise }) => {
        const { refundPaise } = await answerRefund(passId, answer, {
          expectPaise: answer === 'whole' ? wholePaise : sharePaise,
        });
        return refundPaise > 0
          ? `${formatRupees(refundPaise)} goes back for pass ${passId}.`
          : `Pass ${passId} stays on. The answer was sent.`;
      },
    },
  );
}
