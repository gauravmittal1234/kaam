'use server';

import { revalidatePath } from 'next/cache';
import { errors } from '@/lib/errors';
import {
  closePitchCameWith,
  decideVouch,
  markNudge,
  markRoleShared,
  roleIdFrom,
  takeBackVouch,
  writeVouch,
} from '@/modules/growth';
import { asCandidate, type ActionResult } from './as-candidate';
import { asVerifiedHiring } from './as-hiring';

/**
 * Server actions of the loops. The session decides who acts and for which company; a number from
 * the browser only picks one of their own records, and one that is not theirs is not found.
 */

const idFrom = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 2_147_483_647) {
    throw errors.notFound('That was not found.');
  }
  return value;
};

export async function closePitchCameWithAction(arrivalId: unknown): Promise<ActionResult> {
  return asVerifiedHiring('growth.close_pitch_failed', async (actor) => {
    await closePitchCameWith(actor.userId, idFrom(arrivalId));
    revalidatePath('/hiring/applicants');
    return {};
  });
}

export async function markRoleSharedAction(roleId: unknown): Promise<ActionResult> {
  return asVerifiedHiring('growth.share_failed', async (actor) => {
    await markRoleShared(actor, roleIdFrom(roleId));
    return {};
  });
}

export async function markNudgeAction(what: unknown): Promise<ActionResult> {
  return asCandidate('growth.nudge_failed', async (user) => {
    await markNudge(user.id, what === 'closed' ? 'closed' : 'shown');
    return {};
  });
}

export async function writeVouchAction(
  applicationId: unknown,
  input: unknown,
): Promise<ActionResult> {
  return asVerifiedHiring('vouch.write_failed', async (actor) => {
    const id = idFrom(applicationId);
    await writeVouch(actor, id, input);
    revalidatePath(`/hiring/applications/${id}`);
    return {};
  });
}

export async function takeBackVouchAction(applicationId: unknown): Promise<ActionResult> {
  return asVerifiedHiring('vouch.take_back_failed', async (actor) => {
    const id = idFrom(applicationId);
    await takeBackVouch(actor, id);
    revalidatePath(`/hiring/applications/${id}`);
    return {};
  });
}

export async function decideVouchAction(
  vouchId: unknown,
  decision: unknown,
): Promise<ActionResult> {
  return asCandidate('vouch.decide_failed', async (user) => {
    if (decision !== 'show' && decision !== 'hide' && decision !== 'remove') {
      throw errors.validation('Choose whether it shows.');
    }
    await decideVouch(user.id, idFrom(vouchId), decision);
    revalidatePath('/be-found');
    revalidatePath('/tracker', 'layout');
    return {};
  });
}
