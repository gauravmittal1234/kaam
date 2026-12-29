'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errors } from '@/lib/errors';
import {
  addOutsideOffer,
  answerOffer,
  makeOffer,
  removeOutsideOffer,
  updateOutsideOffer,
  withdrawOffer,
  type OfferChoices,
} from '@/modules/offers';
import { asCandidate, type ActionResult } from './as-candidate';
import { asVerifiedHiring } from './as-hiring';

/**
 * Server actions for offers, both sides. The session says who is acting; the module
 * checks the input and that the offer is theirs. Someone else's, a missing one and a
 * malformed id get one answer.
 */

const idSchema = z.number().int().positive().max(2_147_483_647);
function idOf(value: unknown, message = 'That offer was not found.'): number {
  const id = idSchema.safeParse(value);
  if (!id.success) throw errors.notFound(message);
  return id.data;
}
const refreshTeam = () => revalidatePath('/hiring', 'layout');
function refreshOwn(): void {
  revalidatePath('/tracker', 'layout');
  revalidatePath('/offers', 'layout');
}

/**
 * `replaces` is the open offer these terms take the place of, or null for a first offer.
 * `choices` says what is meant about pay outside the posted range and open interviews.
 */
export async function makeOfferAction(
  applicationId: unknown,
  input: unknown,
  replaces: unknown = null,
  choices: unknown = {},
): Promise<ActionResult> {
  return asVerifiedHiring('offers.make_failed', async (actor) => {
    await makeOffer(actor, idOf(applicationId, 'That application was not found.'), input, {
      ...(replaces === null ? {} : { replaces: idOf(replaces) }),
      choices: choices as OfferChoices,
    });
    refreshTeam();
    return {};
  });
}

export async function withdrawOfferAction(offerId: unknown): Promise<ActionResult> {
  return asVerifiedHiring('offers.withdraw_failed', async (actor) => {
    await withdrawOffer(actor, idOf(offerId));
    refreshTeam();
    return {};
  });
}

const answerSchema = z.enum(['accepted', 'declined'], { message: 'Choose accept or decline.' });

export async function answerOfferAction(offerId: unknown, answer: unknown): Promise<ActionResult> {
  return asCandidate('offers.answer_failed', async (user) => {
    const chosen = answerSchema.safeParse(answer);
    if (!chosen.success) throw errors.validation('Choose accept or decline.');
    await answerOffer(user.id, idOf(offerId), chosen.data);
    refreshOwn();
    return {};
  });
}

/** `joined`: the company whose application it was put with. */
export async function addOutsideOfferAction(
  input: unknown,
): Promise<ActionResult<{ joined: string | null }>> {
  return asCandidate('offers.add_failed', async (user) => {
    const { joined } = await addOutsideOffer(user.id, input);
    refreshOwn();
    return { joined: joined?.companyName ?? null };
  });
}

export async function updateOutsideOfferAction(
  offerId: unknown,
  input: unknown,
): Promise<ActionResult<{ joined: string | null }>> {
  return asCandidate('offers.update_failed', async (user) => {
    const { joined } = await updateOutsideOffer(user.id, idOf(offerId), input);
    refreshOwn();
    return { joined: joined?.companyName ?? null };
  });
}

export async function removeOutsideOfferAction(offerId: unknown): Promise<ActionResult> {
  return asCandidate('offers.remove_failed', async (user) => {
    await removeOutsideOffer(user.id, idOf(offerId));
    refreshOwn();
    return {};
  });
}
