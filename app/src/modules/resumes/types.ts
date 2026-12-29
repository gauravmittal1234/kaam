import { z } from 'zod';
import type { ConfirmedProfile } from '@/modules/profile';
import { DESIGN, renamedLook, WEB_DESIGNS, type WebLook } from './web-resume/designs';
import { DEFAULT_REVIEW, reviewSettingsSchema } from './review/types';

/** Shapes, choices and limits of the resume section. Safe to import from client components. */

export const RESUME_FORMATS = [
  'classic',
  'modern',
  'compact',
  'impact',
  'engineer',
  'metrics',
  'statement',
  'studio',
  'consulting',
  'leader',
  'timeline',
  'skills',
  'starter',
  'campus',
] as const;
export type ResumeFormat = (typeof RESUME_FORMATS)[number];

export const RESUME_ACCENTS = ['ink', 'navy', 'green', 'wine', 'plum', 'teal'] as const;
export type ResumeAccent = (typeof RESUME_ACCENTS)[number];
export const ACCENT_LABEL: Record<ResumeAccent, string> = {
  ink: 'Ink',
  navy: 'Navy',
  green: 'Green',
  wine: 'Wine',
  plum: 'Plum',
  teal: 'Teal',
};
/** Each reads at 7:1 or better on white, and white on it. */
export const ACCENT_HEX: Record<ResumeAccent, string> = {
  ink: '#1f2433',
  navy: '#1c3f77',
  green: '#14573f',
  wine: '#7a2340',
  plum: '#4b2a7a',
  teal: '#0d5560',
};

export const RESUME_SECTIONS = ['summary', 'experience', 'education', 'skills'] as const;
export type ResumeSection = (typeof RESUME_SECTIONS)[number];
export const SECTION_LABEL: Record<ResumeSection, string> = {
  summary: 'Summary',
  experience: 'Experience',
  education: 'Education',
  skills: 'Skills',
};

export const MAX_LINKS = 3;
const MAX_HIDDEN = 700;

/** A web address as people type it ("linkedin.com/in/asha"), or null when it is not one. */
export function safeLink(value: string): string | null {
  const typed = value.trim();
  if (!typed || typed.length > 200 || /\s/.test(typed)) return null;
  const text = /^[a-z][a-z0-9+.-]*:/i.test(typed) ? typed : `https://${typed}`;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (url.username || url.password || !/\.[a-z]{2,}$/i.test(url.hostname)) return null;
  return url.toString();
}

/** Limits of what is typed on the Resume screen beside the profile. */
export const MAX_PROJECTS = 6;
export const MAX_PROJECT_LINES = 5;
export const MAX_EXTRA_LINES = 10;
const typed = (max: number) => z.string().trim().max(max);
const extraLines = z.array(typed(300)).max(MAX_EXTRA_LINES);

const itemKey = z.string().regex(/^[a-z0-9:.]{1,60}$/);
const blankOr = <T extends z.ZodType<string>>(schema: T) => z.union([z.literal(''), schema]);

/**
 * The look of the page on the web. A palette belongs to its design. One stored under a design that
 * was replaced is read as the design that took its place.
 */
const webLookSchema: z.ZodType<WebLook | null> = z.preprocess(
  renamedLook,
  z
    .object({ design: z.enum(WEB_DESIGNS), palette: z.string().max(20) })
    .refine(({ design, palette }) => DESIGN[design].palettes.some((item) => item.id === palette))
    .nullable(),
);

/** The parts of the page on the web, in the order it has them until the person moves one. */
export const PAGE_PARTS = [
  'summary',
  'experience',
  'projects',
  'achievements',
  'skills',
  'education',
  'certificates',
  'languages',
] as const;
export type PagePart = (typeof PAGE_PARTS)[number];
export const PAGE_PART_LABEL: Record<PagePart, string> = {
  summary: 'Summary',
  experience: 'Experience',
  projects: 'Projects',
  achievements: 'Achievements',
  skills: 'Skills',
  education: 'Education',
  certificates: 'Certificates',
  languages: 'Languages',
};
export const MAX_NOTE = 140;
const NO_PAGE_CHOICES = { note: '', order: [], hidden: [] };

/** What a person chose for their own resume. Contact lines are typed here and used nowhere else. */
export const resumeSettingsSchema = z.object({
  format: z.enum(RESUME_FORMATS),
  accent: z.enum(RESUME_ACCENTS),
  sections: z.object({
    summary: z.boolean(),
    experience: z.boolean(),
    education: z.boolean(),
    skills: z.boolean(),
  }),
  hiddenJobs: z.array(itemKey).max(60),
  hiddenLines: z.array(itemKey).max(MAX_HIDDEN),
  /** Skills by name, in the order to show them. One not named here follows, in profile order. */
  skillOrder: z.array(z.string().trim().min(1).max(80)).max(80),
  contact: z.object({
    email: blankOr(z.email('Check the email address.').max(255)),
    /**
     * They took the email off. Set where settings are saved, never by a screen. Without it an
     * empty email means that none was typed, and the address they sign in with is shown.
     */
    isEmailOff: z.boolean().optional(),
    phone: blankOr(
      z
        .string()
        .trim()
        .regex(/^\+?[\d][\d\s()-]{5,19}$/, 'Check the phone number.'),
    ),
    /** Null until it is typed: the place on the profile is shown. */
    city: z.string().trim().max(120).nullable(),
    links: z
      .array(
        z
          .string()
          .trim()
          .max(200)
          .refine((value) => value === '' || safeLink(value) !== null, 'Check the link.'),
      )
      .max(MAX_LINKS),
  }),
  /**
   * Parts the profile has no place for, typed here by the person. Left out when empty. Settings
   * from before these existed have none.
   */
  extras: z
    .object({
      projects: z
        .array(
          z.object({
            title: typed(160),
            /** A web address as typed. One that is not real is left out of the resume. */
            link: typed(200),
            dates: typed(60),
            points: z.array(typed(300)).max(MAX_PROJECT_LINES),
          }),
        )
        .max(MAX_PROJECTS),
      achievements: extraLines,
      certificates: extraLines,
      languages: extraLines,
      /** Marks as the person writes them ("8.4 CGPA"), by the key of the education they belong to. */
      marks: z.array(z.object({ key: itemKey, text: typed(40) })).max(20),
    })
    .default(() => ({
      projects: [],
      achievements: [],
      certificates: [],
      languages: [],
      marks: [],
    })),
  /** Null until a design is chosen. One that no longer exists is no choice, and costs no other. */
  web: webLookSchema.default(null).catch(null),
  /** The page on the web alone: the files and the resume in a pitch never read this. */
  page: z
    .object({
      /** "Looking for": in their own words. Shown only when it is filled in. */
      note: typed(MAX_NOTE),
      /** The parts in the order chosen. One not named here keeps its usual place, after them. */
      order: z.array(z.enum(PAGE_PARTS)).max(PAGE_PARTS.length),
      hidden: z.array(z.enum(PAGE_PARTS)).max(PAGE_PARTS.length),
    })
    .default(NO_PAGE_CHOICES)
    .catch(NO_PAGE_CHOICES),
  /** What the review aims at, and what the person chose to leave as it is. */
  review: reviewSettingsSchema.default(DEFAULT_REVIEW),
});
export type ResumeSettings = z.infer<typeof resumeSettingsSchema>;

export const DEFAULT_SETTINGS: ResumeSettings = {
  format: 'classic',
  accent: 'ink',
  sections: { summary: true, experience: true, education: true, skills: true },
  hiddenJobs: [],
  hiddenLines: [],
  skillOrder: [],
  contact: { email: '', phone: '', city: null, links: [] },
  extras: { projects: [], achievements: [], certificates: [], languages: [], marks: [] },
  web: null,
  page: { note: '', order: [], hidden: [] },
  review: DEFAULT_REVIEW,
};

/** The only part of a profile a resume is made from. No pay, no preferences, no notice period. */
export interface ResumeSource {
  fullName: string;
  headline: string | null;
  location: string | null;
  summary: string | null;
  experience: (Pick<
    ConfirmedProfile['experience'][number],
    | 'company'
    | 'title'
    | 'location'
    | 'startYear'
    | 'startMonth'
    | 'endYear'
    | 'endMonth'
    | 'isCurrent'
  > & { highlights: string[] })[];
  education: Pick<
    ConfirmedProfile['education'][number],
    'institution' | 'degree' | 'fieldOfStudy' | 'startYear' | 'endYear'
  >[];
  skills: string[];
}

// --- the document every format is drawn from ----------------------------------------

export const CONTACT_KINDS = ['email', 'phone', 'city', 'link'] as const;
export type ContactKind = (typeof CONTACT_KINDS)[number];

const line = z.string().max(4000);
const contactItem = z.object({
  kind: z.enum(CONTACT_KINDS),
  text: line,
  href: z.string().max(400).nullable(),
});
const job = z.object({
  title: line,
  company: line.nullable(),
  location: line.nullable(),
  dates: line.nullable(),
  points: z.array(line),
  /** Where it can be seen: a project's own address. */
  link: z.object({ text: line, href: z.string().max(400) }).optional(),
});
const section = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('summary'), title: line, paragraphs: z.array(line) }),
  z.object({
    kind: z.literal('results'),
    title: line,
    /** `figure`: the few words of the line that are set in large type, where the template has them. */
    items: z.array(z.object({ text: line, from: line, figure: line.optional() })),
  }),
  /** Skills, each with the lines of work that show it. */
  z.object({
    kind: z.literal('proof'),
    title: line,
    skills: z.array(
      z.object({ name: line, points: z.array(z.object({ text: line, from: line })) }),
    ),
  }),
  z.object({ kind: z.literal('experience'), title: line, jobs: z.array(job) }),
  z.object({
    kind: z.literal('education'),
    title: line,
    entries: z.array(
      z.object({
        title: line,
        place: line.nullable(),
        dates: line.nullable(),
        marks: line.optional(),
      }),
    ),
  }),
  z.object({
    kind: z.literal('skills'),
    title: line,
    skills: z.array(line),
    /** The same skills sorted, in a template that groups them. */
    groups: z.array(z.object({ title: line, skills: z.array(line) })).optional(),
  }),
  /** Achievements and the like, and lines that fit none of the others: kept as they are. */
  z.object({
    kind: z.literal('text'),
    title: line,
    lines: z.array(line),
    isList: z.boolean().optional(),
  }),
]);

export const resumeDocumentSchema = z.object({
  name: line,
  headline: line.nullable(),
  contact: z.array(contactItem),
  /** The page on the web only: what the person says they look for, in their own words. */
  note: line.optional(),
  sections: z.array(section),
});
export type ResumeDocument = z.infer<typeof resumeDocumentSchema>;
export type ResumeDocSection = ResumeDocument['sections'][number];
export type ResumeJob = z.infer<typeof job>;
export type ContactItem = z.infer<typeof contactItem>;
/** A contact line as it is stored with an approval. */
export const contactLineSchema = z.array(contactItem);

/** The copy kept for a public page. */
export const publicContentSchema = z.object({
  document: resumeDocumentSchema,
  accent: z.enum(RESUME_ACCENTS),
  /** Missing on a page from before there were designs: `lookFromAccent` stands in. */
  web: webLookSchema.default(null).catch(null),
});

/** How a document is drawn. */
export interface ResumeLook {
  format: ResumeFormat;
  accent: ResumeAccent;
}

// --- the page on the web ---------------------------------------------------------

/** Which contact lines the public page shows. Each one is off until it is chosen. */
export const pageContactSchema = z.object({
  email: z.boolean(),
  phone: z.boolean(),
  city: z.boolean(),
  links: z.boolean(),
});
export type PageContact = z.infer<typeof pageContactSchema>;
export const NO_CONTACT: PageContact = { email: false, phone: false, city: false, links: false };

export const publishSchema = z.object({
  address: z.string().trim().toLowerCase().max(80),
  contact: pageContactSchema,
  isListed: z.boolean(),
  /** They know that the page shows no way to reach them, and want it so. */
  isUnreachable: z.boolean().default(false),
});
export type PublishInput = z.infer<typeof publishSchema>;

export const BLOCK_REASONS = ['impersonation', 'other_people', 'abuse', 'false_claims'] as const;
export type BlockReason = (typeof BLOCK_REASONS)[number];
export const BLOCK_REASON_LABEL: Record<BlockReason, string> = {
  impersonation: 'It presents someone else as its author',
  other_people: 'It holds private details of other people',
  abuse: 'It holds abusive or unlawful content',
  false_claims: 'It was reported as untrue and could not be confirmed',
};

export interface WebPageState {
  /** The address people open. Null until the first publish. */
  address: string | null;
  isLive: boolean;
  publishedAt: Date | null;
  contact: PageContact;
  isListed: boolean;
  /** The profile or the settings no longer match what is public. */
  hasChanged: boolean;
  blocked: { at: Date; reason: BlockReason } | null;
}
