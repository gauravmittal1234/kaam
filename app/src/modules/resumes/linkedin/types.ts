import { z } from 'zod';

/** Shapes and limits for the LinkedIn page. Safe to import from client components. */

/** What LinkedIn has room for, in characters. */
export const HEADLINE_MAX = 220;
export const ABOUT_MAX = 2600;
/** About how much of the About text shows before "see more". It differs a little by screen. */
export const ABOUT_OPENING = 200;
export const JOB_MAX = 2000;
export const RUNS_PER_DAY = 3;

const key = z.string().regex(/^[\w.:-]{1,60}$/);
export const choicesSchema = z.object({
  /** Which headline of those offered. */
  headline: z.number().int().min(0).max(5).catch(0).default(0),
  /** Their own wording. Null: as offered. */
  headlineText: z.string().max(HEADLINE_MAX).nullable().default(null),
  aboutText: z.string().max(ABOUT_MAX).nullable().default(null),
  jobTexts: z
    .record(key, z.string().max(JOB_MAX))
    .refine((texts) => Object.keys(texts).length <= 40)
    .default({}),
  /** What is on LinkedIn now, pasted by them. */
  nowHeadline: z.string().max(400).default(''),
  nowAbout: z.string().max(4000).default(''),
  done: z.array(key).max(80).default([]),
});
export type Choices = z.infer<typeof choicesSchema>;
export const NO_CHOICES: Choices = choicesSchema.parse({});

/** The AI's words after the checks. What did not pass is not here, and the person's own stands. */
export const writtenSchema = z.object({
  headlines: z.array(z.string().max(HEADLINE_MAX)).max(3),
  about: z.string().max(ABOUT_MAX).nullable(),
  /** By the job's key: its lines. */
  jobs: z.record(z.string(), z.array(z.string().max(700)).max(30)),
  /** The profile and wanted roles it was written from. */
  source: z.string().max(64),
});
export type Written = z.infer<typeof writtenSchema>;

export interface Wanted {
  roles: string[];
  places: string[];
}
/** What the open jobs that fit ask for. */
export interface Demand {
  jobs: number;
  skills: { name: string; count: number }[];
}
export interface Makeover {
  choices: Choices;
  written: Written | null;
  /** Their profile has changed since the AI wrote. */
  isOld: boolean;
  runsLeft: number;
}
