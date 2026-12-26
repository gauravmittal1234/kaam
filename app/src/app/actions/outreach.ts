'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errors } from '@/lib/errors';
import {
  approveDraft,
  cancelFollowUps,
  CHANNELS,
  discardDraft,
  MANUAL_STAGES,
  markConversationSeen,
  recordChannelOpened,
  REPLY_CATEGORIES,
  requestDraft,
  requestSend,
  saveDraft,
  saveReplyDraft,
  sendDraft,
  setPageEnabled,
  setReplyCategory,
  setStage,
  SETTLE_ANSWERS,
  settleSend,
  type SettleResult,
} from '@/modules/outreach';
import { asCandidate, type ActionResult } from './as-candidate';

/**
 * Server actions for the candidate's own outreach. The session decides whose records are
 * touched; an id from the browser only picks one of theirs. Anyone else's record, a
 * missing one and a malformed id all get the same answer. Only candidates may call these.
 */

const idSchema = z.number().int().positive().max(2_147_483_647);
const NOT_FOUND = 'That was not found.';

function idOf(value: unknown, message = NOT_FOUND): number {
  const id = idSchema.safeParse(value);
  if (!id.success) throw errors.notFound(message);
  return id.data;
}
const pitchIdOf = (value: unknown) => idOf(value, 'That pitch was not found.');

function parse<T>(schema: z.ZodType<T>, value: unknown, message: string): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw errors.validation(parsed.error.issues[0]?.message ?? message);
  return parsed.data;
}

const draftInput = z.object({ subject: z.string().max(400), body: z.string().max(20_000) });
const replyInput = z.object({ body: z.string().max(20_000) });

function refresh(pitchId?: number): void {
  revalidatePath('/tracker');
  revalidatePath('/messages');
  revalidatePath('/home');
  revalidatePath('/pitches');
  if (pitchId) {
    revalidatePath(`/tracker/${pitchId}`);
    revalidatePath(`/messages/${pitchId}`);
    revalidatePath(`/pitches/${pitchId}`);
  }
}

/**
 * Send the caller's approved pitch. Queues the send; the job checks everything again.
 * `rolishNoticeShown` is true only from a screen that said the pitch also goes to the
 * hiring team on Rolish; without it, it never does.
 */
export async function sendPitchAction(
  pitchId: unknown,
  rolishNoticeShown?: unknown,
): Promise<ActionResult> {
  return asCandidate('outreach.send_failed', async (user) => {
    const id = pitchIdOf(pitchId);
    await requestSend(user.id, id, { rolishNoticeShown: rolishNoticeShown === true });
    refresh(id);
    return {};
  });
}

/** Ask the AI to draft one of the caller's follow-ups now. */
export async function requestDraftAction(messageId: unknown): Promise<ActionResult> {
  return asCandidate('outreach.request_draft_failed', async (user) => {
    await requestDraft(user.id, idOf(messageId));
    refresh();
    return {};
  });
}

/** Ask the AI to draft a reply on one of the caller's conversations. */
export async function requestReplyDraftAction(pitchId: unknown): Promise<ActionResult> {
  return asCandidate('outreach.request_reply_draft_failed', async (user) => {
    const id = pitchIdOf(pitchId);
    await requestDraft(user.id, null, { replyForPitchId: id });
    refresh(id);
    return {};
  });
}

export async function saveDraftAction(messageId: unknown, input: unknown): Promise<ActionResult> {
  return asCandidate('outreach.save_draft_failed', async (user) => {
    const id = idOf(messageId);
    await saveDraft(user.id, id, parse(draftInput, input, 'Check the text.'));
    refresh();
    return {};
  });
}

export async function saveReplyDraftAction(
  pitchId: unknown,
  input: unknown,
): Promise<ActionResult<{ messageId: number }>> {
  return asCandidate('outreach.save_reply_failed', async (user) => {
    const id = pitchIdOf(pitchId);
    const result = await saveReplyDraft(user.id, id, parse(replyInput, input, 'Check the text.'));
    refresh(id);
    return result;
  });
}

/** Approve the exact text of a follow-up or reply. Sends nothing. */
export async function approveDraftAction(messageId: unknown): Promise<ActionResult> {
  return asCandidate('outreach.approve_draft_failed', async (user) => {
    await approveDraft(user.id, idOf(messageId));
    refresh();
    return {};
  });
}

/** Send an approved follow-up or reply. */
export async function sendDraftAction(messageId: unknown): Promise<ActionResult> {
  return asCandidate('outreach.send_draft_failed', async (user) => {
    await sendDraft(user.id, idOf(messageId));
    refresh();
    return {};
  });
}

/** The caller looked in their Sent folder for a send that could not be confirmed. */
export async function settleSendAction(
  messageId: unknown,
  answer: unknown,
): Promise<ActionResult<{ result: SettleResult }>> {
  return asCandidate('outreach.settle_failed', async (user) => {
    const id = idOf(messageId, 'That message was not found.');
    const value = parse(z.enum(SETTLE_ANSWERS), answer, 'Choose one of the two answers.');
    const result = await settleSend(user.id, id, value);
    refresh();
    return { result };
  });
}

/** Skip a follow-up, or throw away a reply draft. */
export async function discardDraftAction(messageId: unknown): Promise<ActionResult> {
  return asCandidate('outreach.discard_draft_failed', async (user) => {
    await discardDraft(user.id, idOf(messageId));
    refresh();
    return {};
  });
}

export async function cancelFollowUpsAction(pitchId: unknown): Promise<ActionResult> {
  return asCandidate('outreach.cancel_follow_ups_failed', async (user) => {
    const id = pitchIdOf(pitchId);
    await cancelFollowUps(user.id, id);
    refresh(id);
    return {};
  });
}

export async function setReplyCategoryAction(
  replyId: unknown,
  category: unknown,
): Promise<ActionResult> {
  return asCandidate('outreach.set_category_failed', async (user) => {
    const id = idOf(replyId, 'That reply was not found.');
    const value = parse(z.enum(REPLY_CATEGORIES), category, 'Choose one of the listed categories.');
    await setReplyCategory(user.id, id, value);
    refresh();
    return {};
  });
}

export async function setStageAction(pitchId: unknown, stage: unknown): Promise<ActionResult> {
  return asCandidate('outreach.set_stage_failed', async (user) => {
    const id = pitchIdOf(pitchId);
    const value = parse(z.enum(MANUAL_STAGES), stage, 'Choose one of the listed stages.');
    await setStage(user.id, id, value);
    refresh(id);
    return {};
  });
}

export async function setPageEnabledAction(
  pitchId: unknown,
  isEnabled: unknown,
): Promise<ActionResult> {
  return asCandidate('outreach.set_page_failed', async (user) => {
    const id = pitchIdOf(pitchId);
    await setPageEnabled(user.id, id, parse(z.boolean(), isEnabled, 'Choose on or off.'));
    refresh(id);
    return {};
  });
}

/**
 * The caller opened LinkedIn or WhatsApp from a pitch. Only the channel's name arrives
 * here: the message text, and any phone number, never leave the browser.
 */
export async function recordChannelOpenedAction(
  pitchId: unknown,
  channel: unknown,
): Promise<ActionResult> {
  return asCandidate('outreach.channel_failed', async (user) => {
    const id = pitchIdOf(pitchId);
    await recordChannelOpened(
      user.id,
      id,
      parse(z.enum(CHANNELS), channel, 'Choose LinkedIn or WhatsApp.'),
    );
    refresh(id);
    return {};
  });
}

export async function markConversationSeenAction(pitchId: unknown): Promise<ActionResult> {
  return asCandidate('outreach.mark_seen_failed', async (user) => {
    const id = pitchIdOf(pitchId);
    await markConversationSeen(user.id, id);
    refresh(id);
    return {};
  });
}
