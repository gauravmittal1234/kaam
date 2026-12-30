import { recordAudit } from '@/lib/audit';
import { getDb } from '@/lib/db';
import { errors } from '@/lib/errors';
import { getConfirmedProfile } from '@/modules/profile';
import { contactItems, toResumeSource } from './build';
import { DOCX_TYPE, fileNameFor, PDF_TYPE, TEXT_TYPE } from './files';
import { layoutOf, thisMonth } from './layout';
import { toDocx } from './layout/to-docx';
import { toText } from './layout/to-text';
import { layoutPdf } from './pdf';
import { makePhoto, readPhoto, savePhoto } from './photo';
import { makeWebPhoto, type Crop } from './web-photo';
import { loadSettings, loadSignInEmail, storeSettings } from './queries';
import { addedSchema, showcaseSchema } from './showcase';
import type { AimJob } from './review/types';
import {
  BEFORE_TYPES,
  DEFAULT_SETTINGS,
  resumeSettingsSchema,
  type ContactItem,
  type ResumeSettings,
  type ResumeSource,
} from './types';

/** A person's own choices, and their own files. Everything here takes the owner's id. */

export async function getResumeSettings(userId: number): Promise<ResumeSettings> {
  // Settings from before a change of shape fall back to the defaults: nothing is lost but a choice.
  const stored = resumeSettingsSchema.safeParse(fromStore(await loadSettings(userId)));
  const settings = stored.success ? stored.data : DEFAULT_SETTINGS;
  const { contact } = settings;
  if (contact.email || contact.isEmailOff) return settings;
  // Nobody could answer a resume without an address, so the one they sign in with stands on it
  // until they change it or take it off. The page on the web shows only what is ticked there.
  return { ...settings, contact: { ...contact, email: (await loadSignInEmail(userId)) ?? '' } };
}

/**
 * As they are kept. A screen always shows the email that counts, so an empty one was taken off. The
 * template is kept twice: the version of the app before the 30 types refuses a name it does not
 * know, and a person would lose every choice if it had to come back.
 */
export const toStore = (settings: ResumeSettings) => ({
  ...settings,
  format: (BEFORE_TYPES as readonly string[]).includes(settings.format)
    ? settings.format
    : ('classic' as const),
  template: settings.format,
  contact: { ...settings.contact, isEmailOff: settings.contact.email === '' },
});

const fromStore = (stored: unknown): unknown =>
  typeof stored === 'object' && stored !== null && 'template' in stored
    ? { ...stored, format: stored.template }
    : stored;

/**
 * How a company reaches the person from the resume that goes with a pitch: the same lines as on
 * their own resume. The place is left out: the tailored resume already has it under the name.
 */
export async function getPitchContact(userId: number): Promise<ContactItem[]> {
  const { contact } = await getResumeSettings(userId);
  // As words, not links: a file that opens addresses is one a company's mail filter distrusts.
  return contactItems({ ...contact, city: '' }, null).map((item) => ({
    ...item,
    href: null,
  }));
}

export async function saveResumeSettings(userId: number, input: unknown): Promise<void> {
  const parsed = resumeSettingsSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    // Only the contact lines are typed, so only they can be wrong in a way a person can mend.
    throw errors.validation(
      issue?.path[0] === 'contact' && !issue.message.startsWith('Invalid')
        ? issue.message
        : 'Those choices could not be saved. Reload the page and try again.',
    );
  }
  // Read back, a showcase that does not fit is no showcase. Saving one would lose their words.
  const { showcase, added } = input as { showcase?: unknown; added?: unknown };
  if (
    (showcase !== undefined && !showcaseSchema.safeParse(showcase).success) ||
    (added !== undefined && !addedSchema.safeParse(added).success)
  )
    throw errors.validation('Something you added is too long to be saved. Make it shorter.');
  const settings = toStore(parsed.data);
  await getDb().transaction(async (tx) => {
    await storeSettings(tx, userId, settings);
    await recordAudit(
      {
        actorUserId: userId,
        action: 'resume.settings_saved',
        subjectType: 'user',
        subjectId: userId,
        detail: { format: settings.format, accent: settings.accent },
      },
      tx,
    );
  });
}

export async function saveResumePhoto(userId: number, picture: Uint8Array): Promise<void> {
  await savePhoto(userId, await makePhoto(picture), toStore(await getResumeSettings(userId)));
}
export async function removeResumePhoto(userId: number): Promise<void> {
  await savePhoto(userId, null, toStore(await getResumeSettings(userId)));
}

/** The square for the page on the web. It is shown there once the person turns it on and publishes. */
export async function saveWebPhoto(userId: number, picture: Uint8Array, crop: Crop): Promise<void> {
  const settings = toStore(await getResumeSettings(userId));
  await savePhoto(userId, await makeWebPhoto(picture, crop), settings, 'webPhotoKey');
}
export async function removeWebPhoto(userId: number): Promise<void> {
  await savePhoto(userId, null, toStore(await getResumeSettings(userId)), 'webPhotoKey');
}

/** What the resume is made from, or null while there is no confirmed profile. */
export async function getResumeSource(userId: number): Promise<ResumeSource | null> {
  const profile = await getConfirmedProfile(userId);
  return profile ? toResumeSource(profile) : null;
}

export const FILE_KINDS = ['pdf', 'docx', 'txt'] as const;
export type FileKind = (typeof FILE_KINDS)[number];
export interface MadeFile {
  name: string;
  type: string;
  bytes: Uint8Array;
}

/** The same resume as it was put for one job. What the person hid is already out of it. */
interface MadeFor {
  source: ResumeSource;
  company: string;
}

/** The pages of a resume in the person's own design, for a file or for the screen. */
export async function drawResume(userId: number, aim: AimJob | null, made: MadeFor | null = null) {
  const source = made?.source ?? (await getResumeSource(userId));
  if (!source) return null;
  const own = await getResumeSettings(userId);
  const settings = made ? { ...own, hiddenJobs: [], hiddenLines: [], skillOrder: [] } : own;
  const photo = await readPhoto(userId);
  const layout = layoutOf(source, settings, { aim, now: thisMonth(), hasPhoto: photo !== null });
  return { layout, settings, photo };
}

/** The person's resume as a file, as they last set it up. Null without a confirmed profile. */
export async function makeResumeFile(
  userId: number,
  kind: FileKind,
  /** The job it is aimed at, for the templates that name it. */
  aim: AimJob | null = null,
  made: MadeFor | null = null,
): Promise<MadeFile | null> {
  const drawn = await drawResume(userId, aim, made);
  if (!drawn) return null;
  const { layout, settings, photo } = drawn;
  const look = { accent: settings.accent, photo };
  const name = fileNameFor(made ? `${layout.name} - ${made.company}` : layout.name, 'Resume', kind);
  await recordAudit({
    actorUserId: userId,
    action: 'resume.downloaded',
    subjectType: 'user',
    subjectId: userId,
    detail: { kind, format: settings.format },
  });
  switch (kind) {
    case 'pdf':
      return { name, type: PDF_TYPE, bytes: await layoutPdf(layout, look) };
    case 'docx':
      return { name, type: DOCX_TYPE, bytes: new Uint8Array(toDocx(layout, look)) };
    case 'txt':
      return { name, type: TEXT_TYPE, bytes: new TextEncoder().encode(toText(layout)) };
  }
}
