import { z } from 'zod';
import type { ConfirmedProfile } from '@/modules/profile';
import { DESIGN, WEB_DESIGNS, type WebLook } from './web-resume/designs';

// The Resume screens check contact lines in the browser with these schemas. Zod's faster
// path writes code on the fly, which the security policy blocks and reports, so it is off there.
if (typeof window !== 'undefined') z.config({ jitless: true });

/** Shapes, choices and limits of the resume section. Safe to import from client components. */

export const RESUME_FORMATS = ['classic', 'modern', 'compact', 'impact'] as const;
export type ResumeFormat = (typeof RESUME_FORMATS)[number];

export const FORMAT_LABEL: Record<ResumeFormat, string> = {
  classic: 'Classic',
  modern: 'Modern',
  compact: 'Compact',
  impact: 'Impact',
};
export const FORMAT_NOTE: Record<ResumeFormat, string> = {
  classic: 'One column. The safest for company websites that read resumes by machine.',
  modern: 'Your name in a band, skills and education at the side.',
  compact: 'Smaller type and tighter spacing, to fit one page.',
  impact: 'Your strongest results with a figure come first, then your jobs.',
};

export const RESUME_ACCENTS = ['ink', 'navy', 'green', 'wine'] as const;
export type ResumeAccent = (typeof RESUME_ACCENTS)[number];
export const ACCENT_LABEL: Record<ResumeAccent, string> = {
  ink: 'Ink',
  navy: 'Navy',
  green: 'Green',
  wine: 'Wine',
};
/** Each reads at 7:1 or better on white, and white on it. */
export const ACCENT_HEX: Record<ResumeAccent, string> = {
  ink: '#1f2433',
  navy: '#1c3f77',
  green: '#14573f',
  wine: '#7a2340',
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

const itemKey = z.string().regex(/^[a-z0-9:.]{1,60}$/);
const blankOr = <T extends z.ZodType<string>>(schema: T) => z.union([z.literal(''), schema]);

/** The look of the page on the web. A palette belongs to its design. */
const webLookSchema: z.ZodType<WebLook> = z
  .object({ design: z.enum(WEB_DESIGNS), palette: z.string().max(20) })
  .refine(({ design, palette }) => DESIGN[design].palettes.some((item) => item.id === palette));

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
  /** Null until a design is chosen. One that no longer exists is no choice, and costs no other. */
  web: webLookSchema.nullable().default(null).catch(null),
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
  web: null,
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
});
const section = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('summary'), title: line, paragraphs: z.array(line) }),
  z.object({
    kind: z.literal('results'),
    title: line,
    items: z.array(z.object({ text: line, from: line })),
  }),
  z.object({ kind: z.literal('experience'), title: line, jobs: z.array(job) }),
  z.object({
    kind: z.literal('education'),
    title: line,
    entries: z.array(z.object({ title: line, place: line.nullable(), dates: line.nullable() })),
  }),
  z.object({ kind: z.literal('skills'), title: line, skills: z.array(line) }),
  /** Lines that fit none of the others: kept as they are, never dropped. */
  z.object({ kind: z.literal('text'), title: line, lines: z.array(line) }),
]);

export const resumeDocumentSchema = z.object({
  name: line,
  headline: line.nullable(),
  contact: z.array(contactItem),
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
  web: webLookSchema.nullable().default(null).catch(null),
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
