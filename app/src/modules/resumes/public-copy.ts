import { buildResume } from './build';
import { jobKey, publicShowcase, type Added } from './showcase';
import {
  DEFAULT_SETTINGS,
  NO_SPECIAL,
  PAGE_PARTS,
  type PageContact,
  type PagePart,
  type ResumeDocSection,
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

/** Which part of the page a section is. Projects are drawn as jobs are, so its title says which. */
export const partOf = (section: Pick<ResumeDocSection, 'kind' | 'title'>): PagePart | null =>
  PAGE_PARTS.find((part) => part === section.title.toLowerCase()) ??
  PAGE_PARTS.find((part) => part === section.kind) ??
  null;

/**
 * The page has an order of its own, whatever the format of the file behind its button is. With
 * nothing chosen for it, it is exactly the page it was before there was a choice.
 */
export function publicDocument(
  source: ResumeSource,
  settings: ResumeSettings,
  chosen: PageContact,
): ResumeDocument {
  const open = publicSettings(settings, chosen, source.location);
  const { note, order, hidden } = settings.page;
  const { sections, ...document } = buildResume(source, open);
  // Until they add something of their own, the stories they told for their resume stand there.
  const showcase = settings.showcase ? publicShowcase(settings.showcase) : null;
  const stories = settings.showcase
    ? []
    : open.special.stories.filter(
        (story) => story.title.trim() && (story.action.trim() || story.result.trim()),
      );
  return {
    ...document,
    ...(note ? { note } : {}),
    ...(showcase ? { showcase } : {}),
    ...(stories.length > 0 ? { stories } : {}),
    sections: inOrder(withLine(sections, settings.added), order).filter((section) => {
      const part = partOf(section);
      return part === null || !hidden.includes(part);
    }),
  };
}

/** The line they added stands last under its job, word for word. A job that is gone takes it along. */
function withLine(sections: readonly ResumeDocSection[], added: Added): ResumeDocSection[] {
  const text = added.text.trim();
  let isPlaced = !text;
  return sections.map((section) => {
    if (section.kind !== 'experience' || isPlaced) return section;
    const jobs = section.jobs.map((job) => {
      if (isPlaced || jobKey(job) !== added.job) return job;
      isPlaced = true;
      return { ...job, points: [...job.points, text] };
    });
    return { ...section, jobs };
  });
}

/** The parts the person moved stand where they put them; the others follow as they were. */
export function inOrder<Section extends Pick<ResumeDocSection, 'kind' | 'title'>>(
  sections: readonly Section[],
  order: readonly PagePart[],
): Section[] {
  const rank = (section: Section) => {
    const part = partOf(section);
    const at = part === null ? -1 : order.indexOf(part);
    return at === -1 ? order.length : at;
  };
  return [...sections].sort((a, b) => rank(a) - rank(b));
}

/** Whether someone who reads the page can write or call. A city alone is no way to do that. */
export const canBeReached = ({ contact }: Pick<ResumeDocument, 'contact'>): boolean =>
  contact.some((item) => item.kind !== 'city');

/** Nothing of theirs to read on it but who they are. A story or a strength they wrote is something. */
export const isBarePage = (page: ResumeDocument): boolean =>
  page.sections.length === 0 && !page.showcase && !page.stories?.length;
/** The same, and not because they hid what there is. */
export const hasNothingYet = (
  source: ResumeSource,
  settings: ResumeSettings,
  chosen: PageContact,
): boolean =>
  isBarePage(
    publicDocument(
      source,
      {
        ...settings,
        sections: DEFAULT_SETTINGS.sections,
        hiddenJobs: [],
        page: { ...settings.page, hidden: [] },
      },
      chosen,
    ),
  );
export const ONLY_A_NAME = 'Your page shows only your name. Add a job or a project first.';

export const NOBODY_CAN_REACH =
  'Choose how people can reach you, or tick that nobody can contact you from this page.';
