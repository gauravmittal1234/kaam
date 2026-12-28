import { z } from 'zod';
import { QUESTION_IDS, type QuestionId } from './questions';

/** Shapes of the spoken profile. Safe to import from client components. */

export const MOST = { jobs: 8, lines: 8, loose: 8, studies: 5, skills: 25, quote: 600 } as const;

// --- what the AI returns: lenient, and cleaned by `cleanDraft` ---------------------

const aiField = z.object({ value: z.string(), source: z.string() }).nullable();
const aiLine = z.object({ text: z.string(), source: z.string() });
export const aiSpokenSchema = z.object({
  headline: aiField,
  location: aiField,
  next: aiField,
  jobs: z.array(
    z.object({
      company: z.string().nullable(),
      title: z.string().nullable(),
      location: z.string().nullable(),
      startYear: z.number().nullable(),
      startMonth: z.number().nullable(),
      endYear: z.number().nullable(),
      endMonth: z.number().nullable(),
      isCurrent: z.boolean(),
      source: z.string(),
      lines: z.array(aiLine),
    }),
  ),
  loose: z.array(aiLine),
  studies: z.array(
    z.object({
      institution: z.string().nullable(),
      degree: z.string().nullable(),
      fieldOfStudy: z.string().nullable(),
      startYear: z.number().nullable(),
      endYear: z.number().nullable(),
      source: z.string(),
    }),
  ),
  skills: z.array(z.object({ name: z.string(), source: z.string() })),
});
export type AiSpoken = z.infer<typeof aiSpokenSchema>;

// --- the draft, until the person has decided ---------------------------------------

/** The person's own words, copied from the answer they were found in. */
const said = z.object({ question: z.enum(QUESTION_IDS), quote: z.string().min(1).max(MOST.quote) });
export type Said = z.infer<typeof said>;

const text = (max: number) => z.string().min(1).max(max);
const year = z.number().int().min(1950).max(2100).nullable();
const month = z.number().int().min(1).max(12).nullable();
const field = (max: number) => z.object({ text: text(max), said }).nullable();
const line = z.object({
  text: text(600),
  said,
  /** The words as said, because the written line had a number in it that was not said. */
  isOwnWords: z.boolean(),
});
export type SpokenLine = z.infer<typeof line>;

export const spokenDraftSchema = z.object({
  headline: field(200),
  location: field(120),
  next: field(400),
  jobs: z
    .array(
      z.object({
        company: text(200).nullable(),
        title: text(200).nullable(),
        location: text(120).nullable(),
        startYear: year,
        startMonth: month,
        endYear: year,
        endMonth: month,
        isCurrent: z.boolean(),
        said,
        lines: z.array(line).max(MOST.lines),
      }),
    )
    .max(MOST.jobs),
  loose: z.array(line).max(MOST.loose),
  studies: z
    .array(
      z.object({
        institution: text(200).nullable(),
        degree: text(200).nullable(),
        fieldOfStudy: text(200).nullable(),
        startYear: year,
        endYear: year,
        said,
      }),
    )
    .max(MOST.studies),
  skills: z.array(z.object({ name: text(80), said })).max(MOST.skills),
});
export type SpokenDraft = z.infer<typeof spokenDraftSchema>;

// --- what the person confirms ------------------------------------------------------

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => value || null);

/** Checked again, with its messages, by the profile's own schema when it is saved. */
export const confirmedSchema = z.object({
  /** When the profile shown beside the lines was last changed. Null: there was none. */
  seenAt: z.iso.datetime().nullable(),
  fullName: z.string().trim().max(120),
  headline: optional(200),
  location: optional(120),
  next: optional(400),
  jobs: z
    .array(
      z.object({
        /** The job on the profile these lines go under. Null: a new job. */
        into: z.number().int().positive().nullable(),
        company: z.string().trim().max(200),
        title: z.string().trim().max(200),
        location: optional(120),
        startYear: year,
        startMonth: month,
        endYear: year,
        endMonth: month,
        isCurrent: z.boolean(),
        lines: z.array(z.string().trim().min(1).max(600)).max(MOST.lines + MOST.loose),
      }),
    )
    .max(MOST.jobs + MOST.loose),
  studies: z
    .array(
      z.object({
        institution: z.string().trim().max(200),
        degree: optional(200),
        fieldOfStudy: optional(200),
        startYear: year,
        endYear: year,
      }),
    )
    .max(MOST.studies),
  skills: z.array(z.string().trim().min(1).max(80)).max(MOST.skills),
});
export type Confirmed = z.infer<typeof confirmedSchema>;

// --- where somebody is --------------------------------------------------------------

export type Failure = 'service' | 'limit' | 'silent' | 'nothing';
export interface HeardAnswer {
  question: QuestionId;
  /** Null: spoken, and nothing could be heard. */
  text: string | null;
  isSpoken: boolean;
}
export type SpokenState =
  | { stage: 'start'; setsLeft: number }
  | { stage: 'writing'; since: Date; isHeard: boolean }
  | { stage: 'ready'; draft: SpokenDraft; answers: HeardAnswer[] }
  | { stage: 'failed'; failure: Failure; canRetry: boolean; answers: HeardAnswer[] };
