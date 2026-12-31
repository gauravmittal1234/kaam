import { z } from 'zod';
import { WORK_TERMS } from '@/lib/engagement';
import type { ItemOrigin } from './schema';

/** Shapes and limits for the profile module. Safe to import from client components. */

export const LIMITS = {
  resumeFileBytes: 5 * 1024 * 1024,
  resumeTextMinChars: 200,
  resumeTextMaxChars: 50_000,
  resumesPerDay: 10,
  experience: 30,
  highlightsPerEntry: 20,
  education: 15,
  skills: 80,
  quote: 600,
  voiceMinSeconds: 20,
  voiceMaxSeconds: 60,
  voiceBytes: 5 * 1024 * 1024,
  voiceSavesPerDay: 20,
  preferenceValues: 10,
} as const;

const MIN_YEAR = 1950;
const MAX_YEAR = 2100;

// ---------------------------------------------------------------------------
// What the AI returns. Lenient on purpose: it is cleaned by `toResumeDraft`.
// ---------------------------------------------------------------------------

const aiField = z.object({ value: z.string(), source: z.string() }).nullable();

export const aiResumeSchema = z.object({
  readable: z.boolean(),
  fullName: aiField,
  headline: aiField,
  location: aiField,
  summary: aiField,
  experience: z.array(
    z.object({
      company: z.string(),
      title: z.string(),
      location: z.string().nullable(),
      startYear: z.number().nullable(),
      startMonth: z.number().nullable(),
      endYear: z.number().nullable(),
      endMonth: z.number().nullable(),
      isCurrent: z.boolean(),
      source: z.string(),
      highlights: z.array(z.object({ text: z.string(), source: z.string() })),
    }),
  ),
  education: z.array(
    z.object({
      institution: z.string(),
      degree: z.string().nullable(),
      fieldOfStudy: z.string().nullable(),
      startYear: z.number().nullable(),
      endYear: z.number().nullable(),
      source: z.string(),
    }),
  ),
  skills: z.array(z.object({ name: z.string(), source: z.string() })),
});
export type AiResume = z.infer<typeof aiResumeSchema>;

/** For a PDF the AI also returns the resume's text, so quotes can be checked against it. */
export const aiPdfResumeSchema = aiResumeSchema.extend({ resumeText: z.string() });
export type AiPdfResume = z.infer<typeof aiPdfResumeSchema>;

// ---------------------------------------------------------------------------
// The draft kept until the candidate confirms. Strict.
// ---------------------------------------------------------------------------

const text = (max: number) => z.string().trim().min(1).max(max);
const year = z.number().int().min(MIN_YEAR).max(MAX_YEAR).nullable();
const month = z.number().int().min(1).max(12).nullable();
const source = z.string().max(LIMITS.quote).nullable();
const key = z.string().regex(/^[a-z]+(-\d+)+$/);

const draftField = (max: number) => z.object({ value: text(max), source }).nullable();

export const resumeDraftSchema = z.object({
  fullName: draftField(120),
  headline: draftField(200),
  location: draftField(120),
  summary: draftField(2000),
  experience: z
    .array(
      z.object({
        key,
        company: text(200),
        title: text(200),
        location: text(120).nullable(),
        startYear: year,
        startMonth: month,
        endYear: year,
        endMonth: month,
        isCurrent: z.boolean(),
        source,
        highlights: z
          .array(z.object({ key, text: text(600), source }))
          .max(LIMITS.highlightsPerEntry),
      }),
    )
    .max(LIMITS.experience),
  education: z
    .array(
      z.object({
        key,
        institution: text(200),
        degree: text(200).nullable(),
        fieldOfStudy: text(200).nullable(),
        startYear: year,
        endYear: year,
        source,
      }),
    )
    .max(LIMITS.education),
  skills: z.array(z.object({ key, name: text(80), source })).max(LIMITS.skills),
});
export type ResumeDraft = z.infer<typeof resumeDraftSchema>;

// ---------------------------------------------------------------------------
// What the candidate submits when confirming or editing.
// ---------------------------------------------------------------------------

const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} is too long (at most ${max} characters).`)
    .nullish()
    .transform((value) => value || null);
const requiredText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is needed.`)
    .max(max, `${label} is too long (at most ${max} characters).`);
const inputYear = z
  .number()
  .int()
  .min(MIN_YEAR, 'Enter a year from 1950 on.')
  .max(MAX_YEAR, 'Enter a real year.')
  .nullish()
  .transform((value) => value ?? null);
const inputMonth = z
  .number()
  .int()
  .min(1)
  .max(12)
  .nullish()
  .transform((value) => value ?? null);
/** Which draft item or saved item this started as, so its origin can be worked out. */
const ref = z.string().max(40).nullish();

export const profileInputSchema = z.object({
  fullName: requiredText(120, 'Your name'),
  headline: optionalText(200, 'Headline'),
  location: optionalText(120, 'Location'),
  summary: optionalText(2000, 'Summary'),
  experience: z
    .array(
      z
        .object({
          ref,
          company: requiredText(200, 'Company'),
          title: requiredText(200, 'Job title'),
          location: optionalText(120, 'Location'),
          startYear: inputYear,
          startMonth: inputMonth,
          endYear: inputYear,
          endMonth: inputMonth,
          isCurrent: z.boolean().default(false),
          highlights: z
            .array(z.object({ ref, text: requiredText(600, 'Each highlight') }))
            .max(LIMITS.highlightsPerEntry, 'Too many highlights on one job.')
            .default([]),
        })
        .transform((entry) =>
          entry.isCurrent ? { ...entry, endYear: null, endMonth: null } : entry,
        )
        .refine(
          (entry) =>
            entry.startYear === null || entry.endYear === null || entry.endYear >= entry.startYear,
          'A job cannot end before it starts.',
        ),
    )
    .max(LIMITS.experience, 'Too many jobs.')
    .default([]),
  education: z
    .array(
      z.object({
        ref,
        institution: requiredText(200, 'School or college'),
        degree: optionalText(200, 'Degree'),
        fieldOfStudy: optionalText(200, 'Field of study'),
        startYear: inputYear,
        endYear: inputYear,
      }),
    )
    .max(LIMITS.education, 'Too many education entries.')
    .default([]),
  skills: z
    .array(z.object({ ref, name: requiredText(80, 'Each skill') }))
    .max(LIMITS.skills, 'Too many skills.')
    .default([]),
});
export type ProfileInput = z.input<typeof profileInputSchema>;
export type ProfileData = z.output<typeof profileInputSchema>;

/**
 * How far somebody got with checking a draft: what they answered, and the profile as it stood.
 * It may be half typed, so nothing in it is required; it is checked for real when confirmed.
 */
const loose = (max: number) => z.string().max(max).nullish();
const looseNumber = z.number().int().min(0).max(9999).nullish();
export const checkProgressSchema = z.object({
  answers: z.record(z.string().max(40), z.enum(['right', 'out'])),
  input: z.object({
    fullName: z.string().max(120),
    headline: loose(200),
    location: loose(120),
    summary: loose(2000),
    experience: z
      .array(
        z.object({
          ref,
          company: z.string().max(200),
          title: z.string().max(200),
          location: loose(120),
          startYear: looseNumber,
          startMonth: looseNumber,
          endYear: looseNumber,
          endMonth: looseNumber,
          isCurrent: z.boolean(),
          highlights: z
            .array(z.object({ ref, text: z.string().max(600) }))
            .max(LIMITS.highlightsPerEntry),
        }),
      )
      .max(LIMITS.experience),
    education: z
      .array(
        z.object({
          ref,
          institution: z.string().max(200),
          degree: loose(200),
          fieldOfStudy: loose(200),
          startYear: looseNumber,
          endYear: looseNumber,
        }),
      )
      .max(LIMITS.education),
    skills: z.array(z.object({ ref, name: z.string().max(80) })).max(LIMITS.skills),
  }),
});
export type CheckProgress = z.infer<typeof checkProgressSchema>;

// ---------------------------------------------------------------------------
// The confirmed profile, as read back.
// ---------------------------------------------------------------------------

export interface Provenance {
  origin: ItemOrigin;
  /** The resume text this item was read from, when there is one. */
  sourceQuote: string | null;
}

export interface ConfirmedProfile {
  userId: number;
  fullName: string;
  headline: string | null;
  location: string | null;
  summary: string | null;
  confirmedAt: Date;
  updatedAt: Date;
  /** The resume this was confirmed from; null when typed in by hand. */
  resumeFileId: number | null;
  experience: (Provenance & {
    id: number;
    company: string;
    title: string;
    location: string | null;
    startYear: number | null;
    startMonth: number | null;
    endYear: number | null;
    endMonth: number | null;
    isCurrent: boolean;
    highlights: (Provenance & { id: number; text: string })[];
  })[];
  education: (Provenance & {
    id: number;
    institution: string;
    degree: string | null;
    fieldOfStudy: string | null;
    startYear: number | null;
    endYear: number | null;
  })[];
  skills: (Provenance & { id: number; name: string })[];
}

// ---------------------------------------------------------------------------
// Preferences
// ---------------------------------------------------------------------------

export const FUNDING_STAGES = [
  'Bootstrapped',
  'Pre-seed',
  'Seed',
  'Series A',
  'Series B',
  'Series C or later',
  'Public',
] as const;

export const COMPANY_SIZE_BANDS = [
  '1-10',
  '11-50',
  '51-200',
  '201-1,000',
  '1,001-5,000',
  '5,000+',
] as const;

export const INDUSTRIES = [
  'Fintech',
  'Software and SaaS',
  'E-commerce and retail',
  'Health',
  'Education',
  'Logistics and mobility',
  'Consumer apps',
  'AI and data',
  'Media and gaming',
  'Climate and energy',
  'Manufacturing and hardware',
  'Consulting and services',
] as const;

export const NOTICE_PERIOD_DAYS = [0, 15, 30, 45, 60, 90, 120, 180] as const;

const MAX_PAY_INR = 1_000_000_000;
const freeList = (label: string) =>
  z
    .array(z.string().trim().min(1).max(120, `${label}: each entry must be under 120 characters.`))
    .max(LIMITS.preferenceValues, `${label}: at most ${LIMITS.preferenceValues}.`)
    .transform(uniqueIgnoringCase);
const pay = (label: string) =>
  z
    .number(`${label}: enter a number.`)
    .int()
    .min(0, `${label} cannot be negative.`)
    .max(MAX_PAY_INR, `${label} is too large.`);

export function uniqueIgnoringCase(values: string[]): string[] {
  const seen = new Set<string>();
  return values.filter((value) => {
    const folded = value.toLowerCase();
    if (seen.has(folded)) return false;
    seen.add(folded);
    return true;
  });
}

export const preferencesInputSchema = z
  .object({
    roleTitles: freeList('Roles').refine(
      (list) => list.length > 0,
      'Add at least one role you want.',
    ),
    locations: freeList('Locations'),
    isOpenToRemote: z.boolean(),
    industries: z.array(z.enum(INDUSTRIES)).transform((list) => [...new Set(list)]),
    fundingStages: z.array(z.enum(FUNDING_STAGES)).transform((list) => [...new Set(list)]),
    companySizes: z.array(z.enum(COMPANY_SIZE_BANDS)).transform((list) => [...new Set(list)]),
    /** Kinds of work, part time and internship included. Empty: no preference. */
    engagements: z
      .array(z.enum(WORK_TERMS))
      .default([])
      .transform((list) => [...new Set(list)]),
    noticePeriodDays: z.number().int().min(0).max(365).nullable(),
    /** Whole rupees a year. Private. Null: not said, and then no job is judged by its pay. */
    minimumPayInr: pay('Minimum pay').nullable(),
    /** Whole rupees a year. Private and optional. */
    currentPayInr: pay('Current pay').nullable(),
  })
  .refine((value) => value.locations.length > 0 || value.isOpenToRemote, {
    message: 'Add a city, or choose remote.',
    path: ['locations'],
  });
/** What a form on another site asks for. */
export const formFactsSchema = z.object({
  noticePeriodDays: z
    .number('Notice period: enter a number of days.')
    .int('Notice period: enter whole days.')
    .min(0, 'Notice period cannot be negative.')
    .max(365, 'Notice period: at most 365 days.')
    .nullable(),
  currentPayInr: pay('Current pay').nullable(),
  expectedPayInr: pay('Expected pay').nullable(),
});
export type PreferencesInput = z.input<typeof preferencesInputSchema>;

/** What a candidate is looking for. Carries no pay: that is read separately and only for the candidate. */
export interface Preferences {
  roleTitles: string[];
  locations: string[];
  isOpenToRemote: boolean;
  industries: string[];
  fundingStages: string[];
  companySizes: string[];
  /** Kinds of work wanted. Empty: no preference. */
  engagements: string[];
  noticePeriodDays: number | null;
  /** False until the candidate has saved preferences once. */
  isSaved: boolean;
}

export interface OwnPay {
  minimumPayInr: number | null;
  currentPayInr: number | null;
}

export interface VoiceIntroSummary {
  id: number;
  contentType: string;
  byteSize: number;
  durationSeconds: number;
  createdAt: Date;
}

/** Turn the first validation problem into one plain sentence. */
export function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? 'Check what you entered.';
}
