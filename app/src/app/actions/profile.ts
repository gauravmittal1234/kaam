'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requestMatchRecompute } from '@/modules/matching';
import {
  deleteVoiceIntro,
  discardPendingResume,
  getPreferences,
  savePreferences,
  saveProfile,
  submitResumeText,
} from '@/modules/profile';
import { asCandidate, type ActionResult } from './as-candidate';

export type { ActionResult };

/**
 * Server actions for the candidate's own profile. Each one checks the session, works
 * only on the signed-in candidate's own records (the user id never comes from the
 * browser), and validates its input with Zod, here or in the service it calls.
 */

const textSchema = z.string().max(200_000);

export async function submitResumeTextAction(text: unknown): Promise<ActionResult> {
  return asCandidate('resume.paste_failed', async (user) => {
    const parsed = textSchema.safeParse(text);
    await submitResumeText(user.id, parsed.success ? parsed.data : '');
    revalidatePath('/onboarding');
    return {};
  });
}

export async function discardResumeAction(): Promise<ActionResult> {
  return asCandidate('resume.discard_failed', async (user) => {
    await discardPendingResume(user.id);
    revalidatePath('/onboarding');
    return {};
  });
}

const resumeIdSchema = z.number().int().positive().max(2_147_483_647).nullable();

/**
 * Confirm or edit the profile. `fromResumeFileId` confirms the draft read from that
 * resume; the service checks it belongs to the caller. Returns where to go next.
 */
export async function saveProfileAction(
  input: unknown,
  fromResumeFileId: unknown,
): Promise<ActionResult<{ next: '/preferences' | '/profile' }>> {
  return asCandidate('profile.save_failed', async (user) => {
    const resumeId = resumeIdSchema.safeParse(fromResumeFileId ?? null);
    await saveProfile(user.id, input, {
      fromResumeFileId: resumeId.success ? (resumeId.data ?? undefined) : undefined,
    });
    const preferences = await getPreferences(user.id);
    await requestMatchRecompute(user.id);
    revalidatePath('/', 'layout');
    return { next: preferences.isSaved ? ('/profile' as const) : ('/preferences' as const) };
  });
}

export async function savePreferencesAction(input: unknown): Promise<ActionResult> {
  return asCandidate('preferences.save_failed', async (user) => {
    await savePreferences(user.id, input);
    await requestMatchRecompute(user.id);
    revalidatePath('/', 'layout');
    return {};
  });
}

export async function deleteVoiceIntroAction(): Promise<ActionResult> {
  return asCandidate('voice_intro.delete_failed', async (user) => {
    await deleteVoiceIntro(user.id);
    revalidatePath('/profile');
    return {};
  });
}
