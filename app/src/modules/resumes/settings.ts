import { recordAudit } from '@/lib/audit';
import { getDb } from '@/lib/db';
import { errors } from '@/lib/errors';
import { getConfirmedProfile } from '@/modules/profile';
import { buildResume, contactItems, toResumeSource } from './build';
import { toDocx } from './docx';
import { DOCX_TYPE, fileNameFor, PDF_TYPE, TEXT_TYPE } from './files';
import { resumePdf } from './pdf';
import { toPlainText } from './plain-text';
import { loadSettings, loadSignInEmail, storeSettings } from './queries';
import {
  DEFAULT_SETTINGS,
  resumeSettingsSchema,
  type ContactItem,
  type ResumeSettings,
  type ResumeSource,
} from './types';

/** A person's own choices, and their own files. Everything here takes the owner's id. */

export async function getResumeSettings(userId: number): Promise<ResumeSettings> {
  // Settings from before a change of shape fall back to the defaults: nothing is lost but a choice.
  const stored = resumeSettingsSchema.safeParse(await loadSettings(userId));
  const settings = stored.success ? stored.data : DEFAULT_SETTINGS;
  const { contact } = settings;
  if (contact.email || contact.isEmailOff) return settings;
  // Nobody could answer a resume without an address, so the one they sign in with stands on it
  // until they change it or take it off. The page on the web shows only what is ticked there.
  return { ...settings, contact: { ...contact, email: (await loadSignInEmail(userId)) ?? '' } };
}

/** As they are kept. A screen always shows the email that counts, so an empty one was taken off. */
export const toStore = (settings: ResumeSettings): ResumeSettings => ({
  ...settings,
  contact: { ...settings.contact, isEmailOff: settings.contact.email === '' },
});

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

/** The person's resume as a file, as they last set it up. Null without a confirmed profile. */
export async function makeResumeFile(userId: number, kind: FileKind): Promise<MadeFile | null> {
  const source = await getResumeSource(userId);
  if (!source) return null;
  const settings = await getResumeSettings(userId);
  const document = buildResume(source, settings);
  const name = fileNameFor(document.name, 'Resume', kind);
  await recordAudit({
    actorUserId: userId,
    action: 'resume.downloaded',
    subjectType: 'user',
    subjectId: userId,
    detail: { kind, format: settings.format },
  });
  switch (kind) {
    case 'pdf':
      return { name, type: PDF_TYPE, bytes: await resumePdf(document, settings) };
    case 'docx':
      return { name, type: DOCX_TYPE, bytes: new Uint8Array(toDocx(document, settings)) };
    case 'txt':
      return { name, type: TEXT_TYPE, bytes: new TextEncoder().encode(toPlainText(document)) };
  }
}
