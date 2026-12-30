'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errors } from '@/lib/errors';
import {
  addMark,
  correctWords,
  createPairingCode,
  deleteMark,
  deleteNotes,
  draftThankYou,
  linkNotes,
  nameOthers,
  nameSpeaker,
  removeBrowser,
  retrySummary,
  searchNotes,
  type FoundWords,
} from '@/modules/notetaker';
import { listAsksAtHand } from '@/modules/prep';
import { MARK_CHARS } from '@/modules/notetaker/page-contract';
import { asCandidate, type ActionResult } from './as-candidate';

/**
 * Server actions for interview notes. The session says who is acting; the module checks
 * that the record is theirs. Someone else's, a missing one and a malformed id get one answer.
 */

const idSchema = z.number().int().positive().max(2_147_483_647);
function idOf(value: unknown): number {
  const id = idSchema.safeParse(value);
  if (!id.success) throw errors.notFound('Those notes were not found.');
  return id.data;
}
const refresh = () => revalidatePath('/notetaker', 'layout');

/** Show a new code. It is returned once and kept nowhere in a readable form. */
export async function createPairingCodeAction(): Promise<
  ActionResult<{ code: string; expiresAt: string }>
> {
  return asCandidate('notetaker.code_failed', async (user) => {
    const { code, expiresAt } = await createPairingCode(user.id);
    return { code, expiresAt: expiresAt.toISOString() };
  });
}

/** What they prepared to ask, for the interview that is being recorded. None is no failure. */
export async function asksAtHandAction(choice: unknown): Promise<ActionResult<{ asks: string[] }>> {
  return asCandidate('notetaker.asks_failed', async (user) => {
    const [, kind, id] = /^(int|booked)_([1-9]\d{0,9})$/.exec(String(choice)) ?? [];
    if (!id) return { asks: [] };
    const about =
      kind === 'int' ? { pitchId: idOf(Number(id)) } : { interviewId: idOf(Number(id)) };
    return { asks: await listAsksAtHand(user.id, about) };
  });
}

export async function removeBrowserAction(browserId: unknown): Promise<ActionResult> {
  return asCandidate('notetaker.remove_browser_failed', async (user) => {
    await removeBrowser(user.id, idOf(browserId));
    refresh();
    return {};
  });
}

export async function deleteNotesAction(sessionId: unknown): Promise<ActionResult> {
  return asCandidate('notetaker.delete_failed', async (user) => {
    await deleteNotes(user.id, idOf(sessionId));
    return {};
  });
}

export async function retrySummaryAction(sessionId: unknown): Promise<ActionResult> {
  return asCandidate('notetaker.retry_failed', async (user) => {
    await retrySummary(user.id, idOf(sessionId));
    refresh();
    return {};
  });
}

export async function draftThankYouAction(
  sessionId: unknown,
  text: unknown,
): Promise<ActionResult<{ pitchId: number }>> {
  return asCandidate('notetaker.thank_you_failed', async (user) => {
    const body = z.string().max(4000).safeParse(text);
    if (!body.success) throw errors.validation('Write a note of up to 2,000 characters.');
    const { pitchId } = await draftThankYou(user.id, idOf(sessionId), body.data);
    revalidatePath('/messages', 'layout');
    return { pitchId };
  });
}

const wordsSchema = z
  .array(z.object({ id: idSchema, text: z.string().max(5000) }))
  .min(1)
  .max(60);

/** Put sentences of the transcript right. */
export async function correctWordsAction(
  sessionId: unknown,
  sentences: unknown,
): Promise<ActionResult> {
  return asCandidate('notetaker.correct_failed', async (user) => {
    const input = wordsSchema.safeParse(sentences);
    if (!input.success) throw errors.validation('That change could not be read.');
    await correctWords(user.id, idOf(sessionId), input.data);
    refresh();
    return {};
  });
}

const speakerSchema = z.object({
  segmentIds: z.array(idSchema).min(1).max(500),
  side: z.enum(['you', 'others']),
  name: z.string().max(200).nullable(),
});

export async function nameSpeakerAction(
  sessionId: unknown,
  speaker: unknown,
): Promise<ActionResult> {
  return asCandidate('notetaker.speaker_failed', async (user) => {
    const input = speakerSchema.safeParse(speaker);
    if (!input.success) throw errors.validation('Choose who said it.');
    const { segmentIds, side, name } = input.data;
    await nameSpeaker(user.id, idOf(sessionId), segmentIds, { side, name });
    refresh();
    return {};
  });
}

export async function nameOthersAction(sessionId: unknown, name: unknown): Promise<ActionResult> {
  return asCandidate('notetaker.name_others_failed', async (user) => {
    const input = z.string().max(200).safeParse(name);
    if (!input.success) throw errors.validation('Keep the name under 80 characters.');
    await nameOthers(user.id, idOf(sessionId), input.data);
    refresh();
    return {};
  });
}

/** A note of their own, added after the interview. */
export async function addMarkAction(sessionId: unknown, text: unknown): Promise<ActionResult> {
  return asCandidate('notetaker.mark_failed', async (user) => {
    const input = z.string().trim().min(1).max(MARK_CHARS).safeParse(text);
    if (!input.success) {
      throw errors.validation(
        `Write a note of up to ${MARK_CHARS.toLocaleString('en-IN')} characters.`,
      );
    }
    await addMark(user.id, idOf(sessionId), {
      clientMarkId: crypto.randomUUID(),
      atMs: null,
      text: input.data,
    });
    refresh();
    return {};
  });
}

export async function deleteMarkAction(sessionId: unknown, markId: unknown): Promise<ActionResult> {
  return asCandidate('notetaker.mark_delete_failed', async (user) => {
    await deleteMark(user.id, idOf(sessionId), idOf(markId));
    refresh();
    return {};
  });
}

export async function linkNotesAction(
  sessionId: unknown,
  interviewId: unknown,
): Promise<ActionResult> {
  return asCandidate('notetaker.link_failed', async (user) => {
    const input = z
      .string()
      .regex(/^(?:int|booked)_\d{1,10}$/)
      .nullable()
      .safeParse(interviewId);
    if (!input.success) throw errors.notFound('That interview was not found.');
    await linkNotes(user.id, idOf(sessionId), input.data);
    refresh();
    return {};
  });
}

/** Asked for with a request and not an address, so that no word of it lands in a log. */
export async function searchNotesAction(
  words: unknown,
): Promise<ActionResult<{ found: FoundWords[] }>> {
  return asCandidate('notetaker.search_failed', async (user) => {
    const input = z.string().max(200).safeParse(words);
    if (!input.success) throw errors.validation('Search for fewer words.');
    return { found: await searchNotes(user.id, input.data) };
  });
}
