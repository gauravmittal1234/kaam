'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errors, isAppError } from '@/lib/errors';
import {
  acceptSlot,
  addOutsideInterview,
  askForOtherTimes,
  cancelAsCandidate,
  cancelAsHiring,
  proposeInterview,
  proposeNewTimes,
  removeOutsideInterview,
  sayHowItWent,
  updateDetails,
  updateOutsideInterview,
} from '@/modules/interviews';
import { OUTCOMES } from '@/modules/interviews/types';
import { setStage } from '@/modules/outreach';
import { clearReminder } from '@/modules/reminders';
import { asCandidate, type ActionResult } from './as-candidate';
import { asVerifiedHiring } from './as-hiring';

/**
 * Server actions for interviews, both sides. The session says who is acting; the module
 * checks the input and that the interview is theirs. Someone else's, a missing one and a
 * malformed id get one answer.
 */

const idSchema = z.number().int().positive().max(2_147_483_647);
function idOf(value: unknown, message = 'That interview was not found.'): number {
  const id = idSchema.safeParse(value);
  if (!id.success) throw errors.notFound(message);
  return id.data;
}
const refreshTeam = () => revalidatePath('/hiring', 'layout');
function refreshOwn(): void {
  revalidatePath('/tracker', 'layout');
  revalidatePath('/offers', 'layout');
}

// --- the hiring team -------------------------------------------------------------

export async function proposeInterviewAction(
  applicationId: unknown,
  input: unknown,
): Promise<ActionResult> {
  return asVerifiedHiring('interviews.propose_failed', async (actor) => {
    await proposeInterview(actor, idOf(applicationId, 'That application was not found.'), input);
    refreshTeam();
    return {};
  });
}

export async function proposeNewTimesAction(
  interviewId: unknown,
  input: unknown,
): Promise<ActionResult> {
  return asVerifiedHiring('interviews.new_times_failed', async (actor) => {
    await proposeNewTimes(actor, idOf(interviewId), input);
    refreshTeam();
    return {};
  });
}

export async function updateInterviewDetailsAction(
  interviewId: unknown,
  input: unknown,
): Promise<ActionResult> {
  return asVerifiedHiring('interviews.details_failed', async (actor) => {
    await updateDetails(actor, idOf(interviewId), input);
    refreshTeam();
    return {};
  });
}

export async function cancelInterviewAsHiringAction(interviewId: unknown): Promise<ActionResult> {
  return asVerifiedHiring('interviews.cancel_failed', async (actor) => {
    await cancelAsHiring(actor, idOf(interviewId));
    refreshTeam();
    return {};
  });
}

// --- the candidate ---------------------------------------------------------------

export async function acceptSlotAction(
  interviewId: unknown,
  slotId: unknown,
): Promise<ActionResult> {
  return asCandidate('interviews.accept_failed', async (user) => {
    await acceptSlot(user.id, idOf(interviewId), idOf(slotId));
    refreshOwn();
    return {};
  });
}

export async function askForOtherTimesAction(
  interviewId: unknown,
  note: unknown,
): Promise<ActionResult> {
  return asCandidate('interviews.ask_failed', async (user) => {
    await askForOtherTimes(user.id, idOf(interviewId), note);
    refreshOwn();
    return {};
  });
}

export async function cancelInterviewAction(interviewId: unknown): Promise<ActionResult> {
  return asCandidate('interviews.cancel_failed', async (user) => {
    await cancelAsCandidate(user.id, idOf(interviewId));
    refreshOwn();
    return {};
  });
}

/** `joined`: the company whose application it was put with. */
export async function addOutsideInterviewAction(
  input: unknown,
): Promise<ActionResult<{ joined: string | null }>> {
  return asCandidate('interviews.add_failed', async (user) => {
    const { joined } = await addOutsideInterview(user.id, input);
    refreshOwn();
    return { joined: joined?.companyName ?? null };
  });
}

export async function updateOutsideInterviewAction(
  interviewId: unknown,
  input: unknown,
): Promise<ActionResult<{ joined: string | null }>> {
  return asCandidate('interviews.update_failed', async (user) => {
    const { joined } = await updateOutsideInterview(user.id, idOf(interviewId), input);
    refreshOwn();
    return { joined: joined?.companyName ?? null };
  });
}

export async function removeOutsideInterviewAction(interviewId: unknown): Promise<ActionResult> {
  return asCandidate('interviews.remove_failed', async (user) => {
    await removeOutsideInterview(user.id, idOf(interviewId));
    refreshOwn();
    return {};
  });
}

/** How it went. "Not a fit" also ends the application it belongs to; the company is not told. */
export async function sayHowItWentAction(
  interviewId: unknown,
  outcome: unknown,
): Promise<ActionResult> {
  return asCandidate('interviews.outcome_failed', async (user) => {
    const said = z.enum(OUTCOMES).safeParse(outcome);
    if (!said.success) throw errors.validation('Choose one of the three answers.');
    const { pitchId } = await sayHowItWent(user.id, idOf(interviewId), said.data);
    if (pitchId !== null && said.data === 'not_a_fit') {
      // An application that cannot go there any more keeps its stage: the answer itself is saved.
      await setStage(user.id, pitchId, 'not_a_fit').catch((error: unknown) => {
        if (!isAppError(error) || error.code !== 'conflict') throw error;
      });
      await clearReminder(user.id, pitchId);
    }
    refreshOwn();
    revalidatePath('/home');
    return {};
  });
}
