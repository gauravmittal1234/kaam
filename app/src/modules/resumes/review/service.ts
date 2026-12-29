import { recordAudit } from '@/lib/audit';
import { getDb } from '@/lib/db';
import { errors } from '@/lib/errors';
import { getConfirmedProfile, profileToForm, saveProfile } from '@/modules/profile';
import { toResumeSource } from '../build';
import { storeSettings } from '../queries';
import { getResumeSettings, toStore } from '../settings';
import { resumeSettingsSchema, type ResumeSettings, type ResumeSource } from '../types';
import { applyEdits, type EditState } from './edits';
import { editsSchema, type Edit } from './types';

/**
 * Putting a review's change on the resume. The profile is the only place the words live, so that
 * is what changes, through the profile's own save: the change is marked as the person's own.
 */

export interface Reviewed {
  source: ResumeSource;
  settings: ResumeSettings;
  /** The change that puts it back. */
  undo: Edit[];
  /** Whether the profile changed, and not only the choices for the resume. */
  isProfile: boolean;
}

export const STALE =
  'This part of your resume has changed since you opened the page. Reload to see it as it is now.';

/** `userId` is the owner, from the session: only their own profile and choices are ever touched. */
export async function applyReviewEdits(userId: number, input: unknown): Promise<Reviewed> {
  const parsed = editsSchema.safeParse(input);
  if (!parsed.success) {
    throw errors.validation('That change could not be read. Check the words and try again.');
  }
  const profile = await getConfirmedProfile(userId);
  if (!profile) throw errors.notFound();
  const form = profileToForm(profile).input;
  const before = await getResumeSettings(userId);
  const applied = applyEdits(
    {
      headline: profile.headline,
      summary: profile.summary,
      experience: (form.experience ?? []) as EditState['experience'],
      skills: form.skills ?? [],
    },
    before,
    parsed.data,
  );
  if (!applied.ok) {
    if (applied.reason === 'stale') throw errors.conflict(STALE);
    throw errors.validation('There is no more room here. Take something off first.');
  }

  // Both are checked before either is saved.
  const settings = resumeSettingsSchema.safeParse(applied.settings);
  if (!settings.success) {
    const issue = settings.error.issues[0];
    throw errors.validation(
      issue?.path[0] === 'contact' && !issue.message.startsWith('Invalid')
        ? issue.message
        : 'That change could not be saved. Reload the page and try again.',
    );
  }
  const saved = applied.isProfile
    ? await saveProfile(userId, { ...form, ...applied.state }, { onlyOver: profile.updatedAt })
    : profile;
  await getDb().transaction(async (tx) => {
    if (JSON.stringify(settings.data) !== JSON.stringify(before)) {
      await storeSettings(tx, userId, toStore(settings.data));
    }
    await recordAudit(
      {
        actorUserId: userId,
        action: 'resume.review_applied',
        subjectType: 'user',
        subjectId: userId,
        // What kind of change, and never the words.
        detail: { kinds: [...new Set(parsed.data.map((edit) => edit.kind))].join(' ') },
      },
      tx,
    );
  });
  return {
    source: toResumeSource(saved),
    settings: settings.data,
    undo: applied.undo,
    isProfile: applied.isProfile,
  };
}
