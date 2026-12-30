'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { clientAddress } from '@/lib/auth';
import { errors } from '@/lib/errors';
import { RequestLimiter } from '@/lib/http/limit';
import {
  askToMove,
  cancelSession,
  confirmInsiderWorkCode,
  giveFeedback,
  holdSlot,
  moveSession,
  objectToAbsence,
  payForSession,
  releaseHold,
  removePayoutDetails,
  reportProblem,
  requestInsiderWorkCode,
  saveAvailability,
  saveInsiderProfile,
  savePayoutDetails,
  saveSessionNote,
  sayAbsent,
  setMeetingLink,
  setPaused,
  stopBeingInsider,
} from '@/modules/insiders';
import type { Checkout } from '@/ports/payments';
import { asCandidate, type ActionResult } from './as-candidate';

/**
 * Server actions for insider sessions. The session says who is acting; the module checks
 * the input and that the record is theirs. Someone else's session, a missing one and a
 * malformed id get one answer.
 */

const idSchema = z.number().int().positive().max(2_147_483_647);
function idOf(value: unknown): number {
  const id = idSchema.safeParse(value);
  if (!id.success) throw errors.notFound('That session was not found.');
  return id.data;
}
const refresh = () => revalidatePath('/insiders', 'layout');

/** An action on one session that has nothing to give back. */
async function onSession(
  event: string,
  sessionId: unknown,
  work: (userId: number, id: number) => Promise<unknown>,
): Promise<ActionResult> {
  return asCandidate(event, async (user) => {
    await work(user.id, idOf(sessionId));
    refresh();
    return {};
  });
}

// --- being an insider ------------------------------------------------------------

export async function saveInsiderProfileAction(input: unknown): Promise<ActionResult> {
  return asCandidate('insiders.profile_failed', async (user) => {
    await saveInsiderProfile(user.id, input);
    refresh();
    return {};
  });
}

export async function requestInsiderWorkCodeAction(
  email: unknown,
): Promise<ActionResult<{ companyName: string }>> {
  return asCandidate('insiders.code_request_failed', async (user) => {
    const { companyName } = await requestInsiderWorkCode(user.id, email, {
      ip: await clientAddress(),
    });
    return { companyName };
  });
}

export async function confirmInsiderWorkCodeAction(
  code: unknown,
): Promise<ActionResult<{ companyName: string }>> {
  return asCandidate('insiders.code_confirm_failed', async (user) => {
    const result = await confirmInsiderWorkCode(user.id, code);
    refresh();
    return result;
  });
}

export async function saveAvailabilityAction(input: unknown): Promise<ActionResult> {
  return asCandidate('insiders.hours_failed', async (user) => {
    await saveAvailability(user.id, input);
    refresh();
    return {};
  });
}

export async function setPausedAction(isPaused: unknown): Promise<ActionResult> {
  return asCandidate('insiders.pause_failed', async (user) => {
    await setPaused(user.id, isPaused === true);
    refresh();
    return {};
  });
}

export async function stopBeingInsiderAction(): Promise<ActionResult> {
  return asCandidate('insiders.stop_failed', async (user) => {
    await stopBeingInsider(user.id);
    refresh();
    return {};
  });
}

// --- booking -----------------------------------------------------------------------

export async function holdSlotAction(input: unknown): Promise<ActionResult<{ sessionId: number }>> {
  return asCandidate('insiders.hold_failed', async (user) => {
    const { sessionId } = await holdSlot(user.id, input);
    refresh();
    return { sessionId };
  });
}

export async function payForSessionAction(
  sessionId: unknown,
  agreed: unknown,
): Promise<ActionResult<{ checkout: Checkout | null }>> {
  return asCandidate('insiders.pay_failed', async (user) => {
    const checkout = await payForSession(user.id, idOf(sessionId), { agreed: agreed === true });
    if (!checkout) refresh();
    return { checkout };
  });
}

export async function releaseHoldAction(sessionId: unknown): Promise<ActionResult> {
  return onSession('insiders.release_failed', sessionId, releaseHold);
}

// --- a session -----------------------------------------------------------------------

export async function setMeetingLinkAction(
  sessionId: unknown,
  link: unknown,
): Promise<ActionResult> {
  return onSession('insiders.link_failed', sessionId, (userId, id) =>
    setMeetingLink(userId, id, link),
  );
}

export async function moveSessionAction(
  sessionId: unknown,
  startsAt: unknown,
): Promise<ActionResult> {
  return onSession('insiders.move_failed', sessionId, (userId, id) =>
    moveSession(userId, id, startsAt),
  );
}

export async function askToMoveAction(sessionId: unknown): Promise<ActionResult> {
  return onSession('insiders.ask_move_failed', sessionId, (userId, id) => askToMove(userId, id));
}

const shownRefundSchema = z.number().int().min(0).nullable().catch(null);

/** `shownRefundPaise` is the refund the person read. If it would now be less, nothing changes. */
export async function cancelSessionAction(
  sessionId: unknown,
  shownRefundPaise: unknown,
): Promise<ActionResult> {
  return onSession('insiders.cancel_failed', sessionId, (userId, id) =>
    cancelSession(userId, id, { shownRefundPaise: shownRefundSchema.parse(shownRefundPaise) }),
  );
}

export async function sayAbsentAction(sessionId: unknown): Promise<ActionResult> {
  return onSession('insiders.absent_failed', sessionId, (userId, id) => sayAbsent(userId, id));
}

export async function objectToAbsenceAction(sessionId: unknown): Promise<ActionResult> {
  return onSession('insiders.object_failed', sessionId, (userId, id) =>
    objectToAbsence(userId, id),
  );
}

export async function giveFeedbackAction(
  sessionId: unknown,
  input: unknown,
): Promise<ActionResult> {
  return onSession('insiders.feedback_failed', sessionId, (userId, id) =>
    giveFeedback(userId, id, input),
  );
}

export async function reportProblemAction(input: unknown): Promise<ActionResult> {
  return asCandidate('insiders.report_failed', async (user) => {
    await reportProblem(user.id, input);
    refresh();
    return {};
  });
}

export async function saveSessionNoteAction(
  sessionId: unknown,
  note: unknown,
): Promise<ActionResult> {
  return onSession('insiders.note_failed', sessionId, (userId, id) =>
    saveSessionNote(userId, id, note),
  );
}

// --- being paid ----------------------------------------------------------------------

const detailChanges = new RequestLimiter(10, 60 * 60_000);

export async function savePayoutDetailsAction(input: unknown): Promise<ActionResult> {
  return asCandidate('insiders.payout_details_failed', async (user) => {
    if (!detailChanges.allows(String(user.id))) {
      throw errors.rateLimited('You have changed this many times. Try again in an hour.');
    }
    await savePayoutDetails(user.id, input);
    refresh();
    return {};
  });
}

export async function removePayoutDetailsAction(): Promise<ActionResult> {
  return asCandidate('insiders.payout_details_failed', async (user) => {
    await removePayoutDetails(user.id);
    refresh();
    return {};
  });
}
