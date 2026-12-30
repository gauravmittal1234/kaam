'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { errors } from '@/lib/errors';
import { sharedFactsSchema } from '@/lib/shared-facts';
import {
  approveAndSend,
  approveAndSendReply,
  approveDraft,
  cancelFollowUps,
  discardDraft,
  discardPitch,
  getFollowUpBrief,
  getReplyBrief,
  dismissAnswer,
  markConversationSeen,
  markSelfSent,
  OUTREACH_STAGES,
  REPLY_CATEGORIES,
  requestDraft,
  saveDraft,
  saveOwnFollowUp,
  saveOwnReply,
  saveReplyDraft,
  sendDraft,
  setPageEnabled,
  setReplyCategory,
  setStage,
  isEnded,
  SETTLE_ANSWERS,
  settleSend,
  type SettleResult,
  undoSelfSent,
  getTrackerPitch,
} from '@/modules/outreach';
import { clearReminder } from '@/modules/reminders';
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

const sendInput = z.object({
  fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
  from: z.string().max(255).nullable(),
  /** True only from a screen that said the pitch also goes to the hiring team on Rolish. */
  isRolishNoticeShown: z.boolean(),
  /** What they ticked to share with that team. */
  shared: sharedFactsSchema.optional(),
  /** The same, for the notes on the page that say where its facts were read. */
  isSourcesNoticeShown: z.boolean(),
});

/**
 * Approve the caller's pitch as it was on their screen, and send it. `fingerprint` names the
 * exact words and people they were shown, `from` the address: if anything differs now, nothing
 * is approved and nothing goes. Queues the send; the job checks everything again.
 */
export async function sendPitchAction(pitchId: unknown, shown: unknown): Promise<ActionResult> {
  return asCandidate('outreach.send_failed', async (user) => {
    const id = pitchIdOf(pitchId);
    const { fingerprint, from, isRolishNoticeShown, shared, isSourcesNoticeShown } = parse(
      sendInput,
      shown,
      'Read the pitch again, then send it.',
    );
    await approveAndSend(user.id, id, {
      seen: { fingerprint, from },
      rolishNoticeShown: isRolishNoticeShown,
      shared,
      sourcesNoticeShown: isSourcesNoticeShown,
    });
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

const ownText = z.string().max(20_000);

/** What the caller's own AI needs to write a follow-up. No AI of ours is called. */
export async function followUpBriefAction(
  messageId: unknown,
): Promise<ActionResult<{ text: string }>> {
  return asCandidate('outreach.follow_up_brief_failed', async (user) => ({
    text: await getFollowUpBrief(user.id, idOf(messageId)),
  }));
}

export async function replyBriefAction(pitchId: unknown): Promise<ActionResult<{ text: string }>> {
  return asCandidate('outreach.reply_brief_failed', async (user) => ({
    text: await getReplyBrief(user.id, pitchIdOf(pitchId)),
  }));
}

/** What it wrote, pasted by the caller. It becomes a draft; it approves and sends nothing. */
export async function saveOwnFollowUpAction(
  messageId: unknown,
  text: unknown,
): Promise<ActionResult> {
  return asCandidate('outreach.save_own_follow_up_failed', async (user) => {
    const id = idOf(messageId);
    await saveOwnFollowUp(user.id, id, parse(ownText, text, 'Check the text.'));
    refresh();
    return {};
  });
}

export async function saveOwnReplyAction(pitchId: unknown, text: unknown): Promise<ActionResult> {
  return asCandidate('outreach.save_own_reply_failed', async (user) => {
    const id = pitchIdOf(pitchId);
    await saveOwnReply(user.id, id, parse(ownText, text, 'Check the text.'));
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

/**
 * Approve a follow-up or reply exactly as shown: `seen` is the fingerprint the screen was
 * given with the recipient, CC, subject and text. Sends nothing.
 */
export async function approveDraftAction(
  messageId: unknown,
  seen?: unknown,
): Promise<ActionResult> {
  return asCandidate('outreach.approve_draft_failed', async (user) => {
    const shown = parse(z.string().length(64), seen, 'Reload the page, then approve again.');
    await approveDraft(user.id, idOf(messageId), { seen: shown });
    refresh();
    return {};
  });
}

const seenInput = sendInput.pick({ fingerprint: true, from: true });

/**
 * Approve the caller's reply as it was in the window that showed it, and send it. If who it goes
 * to, where it goes from or a word of it differs now, nothing is approved and nothing goes.
 */
export async function sendReplyAction(messageId: unknown, shown: unknown): Promise<ActionResult> {
  return asCandidate('outreach.send_reply_failed', async (user) => {
    const seen = parse(seenInput, shown, 'Read the reply again, then send it.');
    await approveAndSendReply(user.id, idOf(messageId), { seen });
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
    const value = parse(z.enum(OUTREACH_STAGES), stage, 'Choose one of the listed stages.');
    await setStage(user.id, id, value);
    if (isEnded(value)) await clearReminder(user.id, id);
    refresh(id);
    return {};
  });
}

/** The candidate sent the pitch themself: how, and on which day. Rolish sends nothing. */
export async function markSelfSentAction(pitchId: unknown, input: unknown): Promise<ActionResult> {
  return asCandidate('outreach.self_sent_failed', async (user) => {
    const id = pitchIdOf(pitchId);
    await markSelfSent(user.id, id, input);
    refresh(id);
    return {};
  });
}

export async function undoSelfSentAction(pitchId: unknown): Promise<ActionResult> {
  const result = await asCandidate('outreach.self_sent_undo_failed', async (user) => {
    const id = pitchIdOf(pitchId);
    await undoSelfSent(user.id, id);
    refresh(id);
    // An application on another site had nothing but that on it: its page is gone.
    return { isGone: (await getTrackerPitch(user.id, id)) === null };
  });
  if (result.ok && result.isGone) redirect('/tracker');
  return result;
}

/** Throw away a pitch that never went. Its page is gone, so this ends on the applications. */
export async function discardPitchAction(pitchId: unknown): Promise<ActionResult> {
  const result = await asCandidate('outreach.discard_pitch_failed', async (user) => {
    await discardPitch(user.id, pitchIdOf(pitchId));
    refresh();
    revalidatePath('/matches');
    return {};
  });
  if (result.ok) redirect('/tracker');
  return result;
}

/** The last reply needs no answer: it leaves the list of what waits. */
export async function dismissAnswerAction(pitchId: unknown): Promise<ActionResult> {
  return asCandidate('outreach.dismiss_answer_failed', async (user) => {
    const id = idOf(pitchId);
    await dismissAnswer(user.id, id);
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

export async function markConversationSeenAction(pitchId: unknown): Promise<ActionResult> {
  return asCandidate('outreach.mark_seen_failed', async (user) => {
    const id = pitchIdOf(pitchId);
    await markConversationSeen(user.id, id);
    refresh(id);
    return {};
  });
}
