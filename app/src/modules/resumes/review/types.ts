import { z } from 'zod';

/** Shapes of the resume review. Safe to import from client components. */

// --- what the person is aiming at -------------------------------------------------

export const FAMILIES = [
  'tech',
  'product',
  'design',
  'marketing',
  'sales',
  'operations',
  'finance',
  'people',
  'first',
] as const;
export type Family = (typeof FAMILIES)[number];
export const FAMILY_LABEL: Record<Family, string> = {
  tech: 'Tech and data',
  product: 'Product',
  design: 'Design',
  marketing: 'Marketing',
  sales: 'Sales',
  operations: 'Operations',
  finance: 'Finance',
  people: 'HR',
  first: 'First job',
};

export const targetSchema = z
  .discriminatedUnion('kind', [
    z.object({ kind: z.literal('family'), family: z.enum(FAMILIES) }),
    z.object({ kind: z.literal('job'), roleId: z.number().int().positive().max(2_147_483_647) }),
  ])
  .nullable();
export type Target = z.infer<typeof targetSchema>;

const MAX_ASIDE = 300;
/** "no-number/1abc:2def": a check, and the words it was about. */
const asideId = z.string().regex(/^[a-z-]{2,30}\/[a-z0-9:.]{1,60}$/);

/** Kept with the person's other resume settings. */
export const reviewSettingsSchema = z.object({
  target: targetSchema,
  /** Findings the person chose to leave as they are. */
  setAside: z.array(asideId).max(MAX_ASIDE),
});
export type ReviewSettings = z.infer<typeof reviewSettingsSchema>;
export const DEFAULT_REVIEW: ReviewSettings = { target: null, setAside: [] };

/** One job the person can aim at, with the skills its posting asks for. */
export interface AimJob {
  roleId: number;
  title: string;
  company: string;
  /** Why it is offered: they wrote to the company about it, or they saved it or it fits. */
  because: 'applied' | 'fits';
  asks: string[];
}

// --- a finding ---------------------------------------------------------------------

export const GROUPS = ['results', 'wording', 'missing', 'layout'] as const;
export type Group = (typeof GROUPS)[number];
export const GROUP_LABEL: Record<Group, string> = {
  results: 'Results',
  wording: 'Wording',
  missing: 'Missing',
  layout: 'Layout and length',
};

/** Something only the person can fill in. It is always empty to begin with. */
export interface Blank {
  id: string;
  label: string;
  kind: 'number' | 'words';
  /** A few grey words in an empty `words` blank. Never a figure. */
  hint?: string;
}
/** A word that follows a number: "1 person", "6 people". */
export interface Unit {
  of: string;
  one: string;
  many: string;
}
export type Part = string | Blank | Unit;
export const isBlank = (part: Part): part is Blank => typeof part === 'object' && 'id' in part;

/** One way to put a finding right. */
export interface Option {
  id: string;
  label: string;
  /** One short remark under the sentence, such as "Only if you led it yourself". */
  note?: string;
  /** The new words, with blanks where only the person knows. */
  parts?: Part[];
  /** A second line that the first is split into. */
  then?: string;
  /** A change that needs no words. */
  edits?: Edit[];
}

/** Where a finding is on the resume. */
export type Place =
  | { kind: 'line'; job: number; line: number; key: string }
  /** A line of a part typed on the Resume screen: a project, an achievement, a certificate. */
  | { kind: 'extra'; list: ExtraList; at: number; line: number; key: string }
  | { kind: 'job'; job: number; key: string }
  | { kind: 'summary' | 'headline' | 'skills' | 'contact' | 'gap' | 'page' };

/** Which small form answers it, where picking a sentence does not. */
export type Tool =
  | { kind: 'skills'; add: { name: string; from: string | null }[]; take: string[] }
  | { kind: 'contact'; fields: ('email' | 'phone' | 'link')[]; linkLabel?: string }
  | { kind: 'dates'; job: number }
  | { kind: 'write'; job: number }
  | { kind: 'hide'; lines: { key: string; text: string; from: string }[] }
  | { kind: 'gap'; start: YearMonth; end: YearMonth; at: number }
  | { kind: 'go'; href: string; label: string };

export interface YearMonth {
  year: number;
  month: number;
}

export interface Finding {
  /** The check and what it is about: stays the same while those words do. */
  id: string;
  check: CheckId;
  group: Group;
  weight: number;
  title: string;
  /** One short sentence. */
  why: string;
  place: Place;
  /** "Product Manager, Tidewater". */
  where: string;
  /** Their words as they stand, and the part of them that is meant. */
  quote?: string;
  mark?: [number, number];
  options: Option[];
  /** For a missing number: ways to say it without one. */
  withoutNumber?: Option[];
  tool?: Tool;
  /** The words can be typed freely, up to this many letters. */
  canEdit: number | null;
}

export const CHECKS = [
  'no-number',
  'no-base',
  'no-target',
  'weak-opening',
  'passive',
  'first-person',
  'tense',
  'same-opening',
  'line-long',
  'line-short',
  'empty-claim',
  'capitals',
  'slip',
  'full-stops',
  'duplicate',
  'personal',
  'declaration',
  'contact',
  'email-name',
  'link',
  'summary-missing',
  'summary-long',
  'summary-generic',
  'headline-missing',
  'headline-vague',
  'skills-few',
  'skills-many',
  'skills-unlisted',
  'skills-soft',
  'job-empty',
  'job-thin',
  'job-many',
  'dates-missing',
  'dates-wrong',
  'dates-uneven',
  'gap',
  'no-projects',
  'too-long',
  'letters',
] as const;
export type CheckId = (typeof CHECKS)[number];

export interface Review {
  /** What matters most first. */
  open: Finding[];
  aside: Finding[];
  /** How many lines and parts were looked at and have nothing to improve. */
  good: number;
  /** What is strong already, in a few true sentences. */
  strengths: string[];
  /** What it was read as: chosen, or worked out from the latest title. */
  family: Family | null;
}

// --- a change ------------------------------------------------------------------------

const year = z.number().int().min(1950).max(2100).nullable();
const month = z.number().int().min(1).max(12).nullable();
const datesSchema = z.object({
  startYear: year,
  startMonth: month,
  endYear: year,
  endMonth: month,
  isCurrent: z.boolean(),
});
export type Dates = z.infer<typeof datesSchema>;

const words = (max: number) => z.string().max(max);
const at = z.number().int().min(0).max(60);
const jobKey = z.string().regex(/^[a-z0-9.]{1,40}$/);
const itemKey = z.string().regex(/^[a-z0-9:.]{1,60}$/);
const names = z.array(words(80)).max(80);

export const EXTRA_LISTS = ['project', 'achievements', 'certificates'] as const;
export type ExtraList = (typeof EXTRA_LISTS)[number];

/** `from` is what the person was looking at. If that is no longer there, nothing is changed. */
export const editSchema = z.discriminatedUnion('kind', [
  /** The lines of one job as they are to be. `was`: which line each one is, or null for a new one. */
  z.object({
    kind: z.literal('lines'),
    job: jobKey,
    from: z.array(words(600)).max(20),
    to: z.array(z.object({ was: at.nullable(), text: words(600) })).max(20),
  }),
  z.object({
    kind: z.literal('extra'),
    list: z.enum(EXTRA_LISTS),
    at,
    from: z.array(words(300)).max(20),
    to: z.array(words(300)).max(20),
  }),
  z.object({ kind: z.literal('headline'), from: words(200), to: words(200) }),
  z.object({ kind: z.literal('summary'), from: words(2000), to: words(2000) }),
  z.object({ kind: z.literal('skills'), from: names, to: names }),
  z.object({ kind: z.literal('dates'), job: jobKey, from: datesSchema, to: datesSchema }),
  z.object({
    kind: z.literal('addJob'),
    at,
    title: words(200),
    company: words(200),
    dates: datesSchema,
  }),
  z.object({ kind: z.literal('dropJob'), job: jobKey }),
  z.object({
    kind: z.literal('contact'),
    email: words(255).optional(),
    phone: words(30).optional(),
    links: z.array(words(200)).max(3).optional(),
  }),
  z.object({
    kind: z.literal('hide'),
    lines: z.array(itemKey).max(100),
    isHidden: z.boolean(),
  }),
  z.object({ kind: z.literal('format'), to: words(30) }),
  z.object({
    kind: z.literal('aside'),
    ids: z.array(asideId).max(MAX_ASIDE),
    isAside: z.boolean(),
  }),
  z.object({ kind: z.literal('aim'), target: targetSchema }),
]);
export type Edit = z.infer<typeof editSchema>;
export const editsSchema = z.array(editSchema).min(1).max(40);
