'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errors } from '@/lib/errors';
import { requestMatchRecompute } from '@/modules/matching';
import {
  deleteVoiceIntro,
  discardPendingResume,
  retryResume,
  getPreferences,
  saveCheckProgress,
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

/** Read the resume that did not work once more, as it was given. */
export async function retryResumeAction(): Promise<ActionResult> {
  return asCandidate('resume.retry_failed', async (user) => {
    await retryResume(user.id);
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

/** Keep how far they got with checking a resume. Looked at again when they confirm. */
export async function saveCheckProgressAction(
  resumeFileId: unknown,
  progress: unknown,
): Promise<ActionResult> {
  return asCandidate('profile.check_not_kept', async (user) => {
    const id = resumeIdSchema.safeParse(resumeFileId);
    if (!id.success || id.data === null) throw errors.notFound();
    await saveCheckProgress(user.id, id.data, progress);
    // Coming back shows what is kept now, not the page as it was first sent.
    revalidatePath('/onboarding');
    return {};
  });
}

const checkSchema = z.object({
  answers: z.record(z.string().max(40), z.enum(['right', 'out'])),
  isRestLeftOut: z.boolean(),
});

/**
 * Confirm or edit the profile. `fromResumeFileId` confirms the draft read from that
 * resume; the service checks it belongs to the caller, and that every doubtful line in it was
 * answered in `check`. Returns where to go next.
 */
export async function saveProfileAction(
  input: unknown,
  fromResumeFileId: unknown,
  check?: unknown,
): Promise<ActionResult<{ next: '/preferences' | '/profile' }>> {
  return asCandidate('profile.save_failed', async (user) => {
    const resumeId = resumeIdSchema.safeParse(fromResumeFileId ?? null);
    const answered = checkSchema.safeParse(check);
    await saveProfile(user.id, input, {
      fromResumeFileId: resumeId.success ? (resumeId.data ?? undefined) : undefined,
      ...(answered.success ? { check: answered.data } : {}),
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
