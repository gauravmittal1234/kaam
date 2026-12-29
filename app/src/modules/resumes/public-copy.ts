import { buildResume } from './build';
import {
  NO_SPECIAL,
  type PageContact,
  type ResumeDocument,
  type ResumeSettings,
  type ResumeSource,
} from './types';

/** What a public page is made of. Pure, so the preview and the page itself cannot differ. */

/**
 * The contact lines a page may show, and no other. What only a form or an employer abroad asks for
 * stays out, and so do licence numbers, which can be used to pass for someone.
 */
export function publicSettings(
  settings: ResumeSettings,
  chosen: PageContact,
  location: string | null,
): ResumeSettings {
  const { contact, special } = settings;
  return {
    ...settings,
    contact: {
      email: chosen.email ? contact.email : '',
      phone: chosen.phone ? contact.phone : '',
      // An empty city, not null: null would fall back to the place on the profile.
      city: chosen.city ? (contact.city ?? location ?? '') : '',
      links: chosen.links ? contact.links : [],
    },
    special: {
      ...special,
      personal: NO_SPECIAL.personal,
      letter: NO_SPECIAL.letter,
      licences: special.licences.map((one) => ({ ...one, number: '' })),
    },
  };
}

/** The page is in one order, whatever the format of the file behind its button is. */
export const publicDocument = (
  source: ResumeSource,
  settings: ResumeSettings,
  chosen: PageContact,
): ResumeDocument => buildResume(source, publicSettings(settings, chosen, source.location));

/** Whether someone who reads the page can write or call. A city alone is no way to do that. */
export const canBeReached = ({ contact }: Pick<ResumeDocument, 'contact'>): boolean =>
  contact.some((item) => item.kind !== 'city');

export const NOBODY_CAN_REACH =
  'Choose how people can reach you, or tick that nobody can contact you from this page.';
