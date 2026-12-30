'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errors } from '@/lib/errors';
import {
  addRecipient,
  chooseOtherPerson,
  FOUND_TYPES,
  keepEarlierDraft,
  keepTheRest,
  letRolishWrite,
  listOtherPeople,
  pasteOwnDraft,
  putRecipientFirst,
  removeRecipient,
  requestRecheck,
  restoreDocumentVersion,
  retryPitch,
  rewriteAboutTopic,
  saveDocument,
  setSizeTier,
  setVoiceIntroIncluded,
  setWriterChoice,
  startPitch,
  WRITERS,
  type OtherPerson,
  type OwnProblem,
  type SaveResult,
  type Writer,
} from '@/modules/pitch';
import { asCandidate, type ActionResult } from './as-candidate';

/**
 * Server actions for the candidate's own pitches. The session decides whose pitch is
 * touched; an id from the browser only picks one of theirs. Anyone else's pitch, a
 * missing one and a malformed id all get the same answer.
 */

const idSchema = z.number().int().positive().max(2_147_483_647);

function pitchIdOf(value: unknown): number {
  const id = idSchema.safeParse(value);
  if (!id.success) throw errors.notFound('That pitch was not found.');
  return id.data;
}

/** Left out, the person's own setting decides. */
function writerOf(value: unknown): { writer?: Writer } {
  if (value === undefined) return {};
  const writer = z.enum(WRITERS).safeParse(value);
  if (!writer.success) throw errors.validation('Choose Rolish or your own AI.');
  return { writer: writer.data };
}

function refresh(pitchId: number): void {
  revalidatePath(`/pitches/${pitchId}`);
  revalidatePath('/pitches');
}

/** Start a pitch for a role in the caller's matches, or find the one they already have. */
export async function startPitchAction(
  roleId: unknown,
  writer?: unknown,
): Promise<ActionResult<{ pitchId: number; created: boolean }>> {
  return asCandidate('pitch.start_failed', async (user) => {
    const id = idSchema.safeParse(roleId);
    if (!id.success) throw errors.notFound('That role is not in your matches.');
    const result = await startPitch(user.id, id.data, writerOf(writer));
    revalidatePath('/pitches');
    revalidatePath('/matches');
    return result;
  });
}

export async function retryPitchAction(pitchId: unknown, writer?: unknown): Promise<ActionResult> {
  return asCandidate('pitch.retry_failed', async (user) => {
    const id = pitchIdOf(pitchId);
    await retryPitch(user.id, id, writerOf(writer));
    refresh(id);
    return {};
  });
}

/** Write the pitch again about another of the topics weighed for it. One draft of the day's. */
export async function rewriteAboutTopicAction(
  pitchId: unknown,
  title: unknown,
): Promise<ActionResult> {
  return asCandidate('pitch.rewrite_failed', async (user) => {
    const id = pitchIdOf(pitchId);
    await rewriteAboutTopic(user.id, id, title);
    refresh(id);
    return {};
  });
}

/** Who writes the caller's drafts from now on: Rolish, or their own AI. */
export async function setWriterChoiceAction(writer: unknown): Promise<ActionResult> {
  return asCandidate('pitch.set_writer_failed', async (user) => {
    await setWriterChoice(user.id, writer);
    revalidatePath('/preferences');
    return {};
  });
}

interface OwnDraftAnswer {
  isSaved: boolean;
  /** Refused, but kept: single sentences can be put right. */
  isHeld: boolean;
  problems: OwnProblem[];
}
const answerOf = (result: SaveResult): OwnDraftAnswer =>
  result.isSaved
    ? { isSaved: true, isHeld: false, problems: [] }
    : { isSaved: false, isHeld: result.isHeld, problems: result.problems };

/** What the caller's own AI wrote, pasted by them. Untrusted text: read and checked by rule. */
export async function pasteOwnDraftAction(
  pitchId: unknown,
  text: unknown,
): Promise<ActionResult<OwnDraftAnswer>> {
  return asCandidate('pitch.paste_failed', async (user) => {
    const id = pitchIdOf(pitchId);
    const result = await pasteOwnDraft(user.id, id, text);
    refresh(id);
    return answerOf(result);
  });
}

/** Keep the refused draft without the sentences that were refused. */
export async function keepTheRestAction(pitchId: unknown): Promise<ActionResult<OwnDraftAnswer>> {
  return asCandidate('pitch.keep_rest_failed', async (user) => {
    const id = pitchIdOf(pitchId);
    const result = await keepTheRest(user.id, id);
    refresh(id);
    return answerOf(result);
  });
}

export async function letRolishWriteAction(pitchId: unknown): Promise<ActionResult> {
  return asCandidate('pitch.let_rolish_write_failed', async (user) => {
    const id = pitchIdOf(pitchId);
    await letRolishWrite(user.id, id);
    refresh(id);
    return {};
  });
}

export async function keepEarlierDraftAction(pitchId: unknown): Promise<ActionResult> {
  return asCandidate('pitch.keep_earlier_failed', async (user) => {
    const id = pitchIdOf(pitchId);
    await keepEarlierDraft(user.id, id);
    refresh(id);
    return {};
  });
}

/** Save the caller's edit of the email, the case study or the tailored resume. */
export async function savePitchDocumentAction(
  pitchId: unknown,
  kind: unknown,
  input: unknown,
): Promise<ActionResult<{ changed: boolean; isBehind?: boolean }>> {
  return asCandidate('pitch.save_document_failed', async (user) => {
    const id = pitchIdOf(pitchId);
    const result = await saveDocument(user.id, id, kind, input);
    refresh(id);
    return result;
  });
}

export async function restorePitchVersionAction(
  pitchId: unknown,
  kind: unknown,
  versionNo: unknown,
): Promise<ActionResult<{ changed: boolean }>> {
  return asCandidate('pitch.restore_version_failed', async (user) => {
    const id = pitchIdOf(pitchId);
    const result = await restoreDocumentVersion(user.id, id, kind, versionNo);
    refresh(id);
    return result;
  });
}

/** Ask for the claims check to be run again on the current text. */
export async function recheckPitchAction(pitchId: unknown): Promise<ActionResult> {
  return asCandidate('pitch.recheck_failed', async (user) => {
    const id = pitchIdOf(pitchId);
    await requestRecheck(user.id, id);
    refresh(id);
    return {};
  });
}

export async function setPitchSizeAction(pitchId: unknown, tier: unknown): Promise<ActionResult> {
  return asCandidate('pitch.set_size_failed', async (user) => {
    const id = pitchIdOf(pitchId);
    await setSizeTier(user.id, id, tier);
    refresh(id);
    return {};
  });
}

export async function addPitchRecipientAction(
  pitchId: unknown,
  input: unknown,
): Promise<ActionResult<{ hasEmail: boolean }>> {
  return asCandidate('pitch.add_recipient_failed', async (user) => {
    const id = pitchIdOf(pitchId);
    const result = await addRecipient(user.id, id, input);
    refresh(id);
    return result;
  });
}

export async function removePitchRecipientAction(
  pitchId: unknown,
  recipientId: unknown,
): Promise<ActionResult> {
  return asCandidate('pitch.remove_recipient_failed', async (user) => {
    const id = pitchIdOf(pitchId);
    await removeRecipient(user.id, id, recipientId);
    refresh(id);
    return {};
  });
}

/** The first email goes to this one; whoever was first gets the copy. */
export async function putPitchRecipientFirstAction(
  pitchId: unknown,
  recipientId: unknown,
): Promise<ActionResult> {
  return asCandidate('pitch.put_first_failed', async (user) => {
    const id = pitchIdOf(pitchId);
    await putRecipientFirst(user.id, id, recipientId);
    refresh(id);
    return {};
  });
}

/** Who else the finder already has for the same place. Reads only what is stored. */
export async function otherPitchPeopleAction(
  pitchId: unknown,
  type: unknown,
): Promise<ActionResult<{ people: OtherPerson[] }>> {
  return asCandidate('pitch.other_people_failed', async (user) => {
    const place = z.enum(FOUND_TYPES).safeParse(type);
    if (!place.success) throw errors.validation('Choose a person on this pitch.');
    return { people: await listOtherPeople(user.id, pitchIdOf(pitchId), place.data) };
  });
}

export async function choosePitchPersonAction(
  pitchId: unknown,
  input: unknown,
): Promise<ActionResult> {
  return asCandidate('pitch.choose_person_failed', async (user) => {
    const id = pitchIdOf(pitchId);
    await chooseOtherPerson(user.id, id, input);
    refresh(id);
    return {};
  });
}

export async function setPitchVoiceIntroAction(
  pitchId: unknown,
  include: unknown,
): Promise<ActionResult> {
  return asCandidate('pitch.set_voice_failed', async (user) => {
    const id = pitchIdOf(pitchId);
    await setVoiceIntroIncluded(user.id, id, include);
    refresh(id);
    return {};
  });
}
