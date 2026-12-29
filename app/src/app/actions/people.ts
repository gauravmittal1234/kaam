'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errors } from '@/lib/errors';
import {
  answerInvitation,
  blockCompany,
  invitePerson,
  markInvitationSeen,
  reportInvitation,
  sendInvitedMessage,
  sendTeamMessage,
  setFinding,
  setNoticeShown,
  unblockCompany,
  withdrawInvitation,
} from '@/modules/people';
import { asCandidate, type ActionResult } from './as-candidate';
import { asVerifiedHiring } from './as-hiring';

/**
 * Being found and being invited. The session decides who acts and for which company; a number
 * from the browser only picks one of their own records.
 */
const idSchema = z.number().int().positive().max(2_147_483_647);
function idOf(value: unknown, message = 'That invitation was not found.'): number {
  const id = idSchema.safeParse(value);
  if (!id.success) throw errors.notFound(message);
  return id.data;
}
const isYes = (value: unknown): boolean => {
  if (typeof value !== 'boolean') throw errors.validation('Choose on or off.');
  return value;
};
const refreshOwn = (id?: number) => {
  for (const path of ['/messages', '/home', '/be-found']) revalidatePath(path);
  if (id) revalidatePath(`/messages/invitations/${id}`);
};
const refreshTeam = () => revalidatePath('/hiring/people', 'layout');

// --- the candidate ---------------------------------------------------------------------------

export async function setFindingAction(isOn: unknown): Promise<ActionResult> {
  return asCandidate('people.finding_failed', async (user) => {
    await setFinding(user.id, isYes(isOn));
    refreshOwn();
    return {};
  });
}

export async function setNoticeShownAction(isShown: unknown): Promise<ActionResult> {
  return asCandidate('people.notice_failed', async (user) => {
    await setNoticeShown(user.id, isYes(isShown));
    refreshOwn();
    return {};
  });
}

export async function blockCompanyAction(name: unknown): Promise<ActionResult> {
  return asCandidate('people.block_failed', async (user) => {
    await blockCompany(user.id, name);
    refreshOwn();
    return {};
  });
}

export async function unblockCompanyAction(blockId: unknown): Promise<ActionResult> {
  return asCandidate('people.unblock_failed', async (user) => {
    await unblockCompany(user.id, idOf(blockId, 'That company was not found.'));
    refreshOwn();
    return {};
  });
}

export async function answerInvitationAction(id: unknown, answer: unknown): Promise<ActionResult> {
  return asCandidate('people.answer_failed', async (user) => {
    if (answer !== 'yes' && answer !== 'no') throw errors.validation('Choose yes or no.');
    await answerInvitation(user.id, idOf(id), answer);
    refreshOwn(idOf(id));
    return {};
  });
}

export async function reportInvitationAction(id: unknown, reason: unknown): Promise<ActionResult> {
  return asCandidate('people.report_failed', async (user) => {
    await reportInvitation(user.id, idOf(id), reason);
    refreshOwn(idOf(id));
    return {};
  });
}

export async function sendInvitedMessageAction(id: unknown, body: unknown): Promise<ActionResult> {
  return asCandidate('people.message_failed', async (user) => {
    await sendInvitedMessage(user.id, idOf(id), body);
    refreshOwn(idOf(id));
    return {};
  });
}

export async function markOwnInvitationSeenAction(id: unknown): Promise<ActionResult> {
  return asCandidate('people.seen_failed', async (user) => {
    await markInvitationSeen({ candidateUserId: user.id }, idOf(id));
    refreshOwn(idOf(id));
    return {};
  });
}

// --- the hiring team -------------------------------------------------------------------------

export async function invitePersonAction(
  roleId: unknown,
  key: unknown,
  note: unknown,
): Promise<ActionResult<{ invitationId: number }>> {
  return asVerifiedHiring('people.invite_failed', async (actor) => {
    const made = await invitePerson(actor, {
      roleId: idOf(roleId, 'That open role was not found.'),
      key,
      note,
    });
    refreshTeam();
    return made;
  });
}

export async function withdrawInvitationAction(id: unknown): Promise<ActionResult> {
  return asVerifiedHiring('people.withdraw_failed', async (actor) => {
    await withdrawInvitation(actor, idOf(id));
    refreshTeam();
    return {};
  });
}

export async function sendTeamMessageAction(id: unknown, body: unknown): Promise<ActionResult> {
  return asVerifiedHiring('people.team_message_failed', async (actor) => {
    await sendTeamMessage(actor, idOf(id), body);
    refreshTeam();
    return {};
  });
}

export async function markTeamInvitationSeenAction(id: unknown): Promise<ActionResult> {
  return asVerifiedHiring('people.team_seen_failed', async (actor) => {
    await markInvitationSeen(actor, idOf(id));
    refreshTeam();
    return {};
  });
}
