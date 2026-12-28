'use server';

import { revalidatePath } from 'next/cache';
import { requestMatchRecompute } from '@/modules/matching';
import {
  applyReviewEdits,
  publishWebPage,
  saveResumeSettings,
  takeDownWebPage,
  type Reviewed,
} from '@/modules/resumes';
import { asCandidate, type ActionResult } from './as-candidate';

/**
 * The resume section. Whose resume it is comes from the session; what the browser sends is
 * checked by the module.
 */

export async function saveResumeSettingsAction(settings: unknown): Promise<ActionResult> {
  return asCandidate('resume.save_failed', async (user) => {
    await saveResumeSettings(user.id, settings);
    // So that going back to the page never shows, and then saves, choices from before.
    revalidatePath('/resume', 'layout');
    return {};
  });
}

/** Put a change from the review on the resume. The answer holds the resume as it now is. */
export async function applyReviewEditsAction(edits: unknown): Promise<ActionResult<Reviewed>> {
  return asCandidate('resume.review_failed', async (user) => {
    const result = await applyReviewEdits(user.id, edits);
    if (result.isProfile) {
      await requestMatchRecompute(user.id);
      revalidatePath('/', 'layout');
    } else revalidatePath('/resume', 'layout');
    return result;
  });
}

export async function publishWebPageAction(input: unknown): Promise<ActionResult<{ url: string }>> {
  return asCandidate('resume.publish_failed', async (user) => {
    const result = await publishWebPage(user.id, input);
    revalidatePath('/resume', 'layout');
    return result;
  });
}

export async function takeDownWebPageAction(): Promise<ActionResult> {
  return asCandidate('resume.take_down_failed', async (user) => {
    await takeDownWebPage(user.id);
    revalidatePath('/resume', 'layout');
    return {};
  });
}
