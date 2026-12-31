import { z } from 'zod';
import { isDay } from '@/lib/india-time';
import { typedText } from '@/lib/typed-text';

/** What a candidate writes down after an interview. Safe to import from client components. */

export const WENT = ['well', 'fine', 'badly'] as const;
export type Went = (typeof WENT)[number];
export const WENT_LABEL: Record<Went, string> = { well: 'Well', fine: 'Fine', badly: 'Badly' };

export const LIMITS = {
  name: 200,
  roleTitle: 300,
  question: 500,
  text: 2000,
  liked: 300,
  promise: 200,
  questions: 20,
  promises: 10,
} as const;

const day = z.string().refine(isDay, 'Choose a day.');
export const askedSchema = z.object({
  text: typedText(LIMITS.question, 'a question'),
  went: z.enum(WENT),
});
export type AskedThere = z.infer<typeof askedSchema>;

export const debriefInput = z.object({
  interviewId: z.number().int().positive().max(2_147_483_647).nullable().default(null),
  companyName: typedText(LIMITS.name, 'the company').pipe(z.string().min(1, 'Add the company.')),
  roleTitle: typedText(LIMITS.roleTitle, 'the role').pipe(z.string().min(1, 'Add the role.')),
  heldOn: day,
  met: typedText(LIMITS.name, 'who you met').default(''),
  questions: z
    .array(askedSchema)
    .max(LIMITS.questions, `Keep it to ${LIMITS.questions} questions.`)
    .default([]),
  wentWell: typedText(LIMITS.text, 'what went well').default(''),
  wouldChange: typedText(LIMITS.text, 'what you would change').default(''),
  learned: typedText(LIMITS.text, 'what you learned').default(''),
  liked: typedText(LIMITS.liked, 'what you liked').default(''),
  promises: z
    .array(
      z.object({
        /** Null: a new one. */
        id: z.number().int().positive().nullable().default(null),
        isMine: z.boolean(),
        what: typedText(LIMITS.promise, 'a promise'),
        dueOn: day.nullable().default(null),
      }),
    )
    .max(LIMITS.promises, `Keep it to ${LIMITS.promises} promises.`)
    .default([]),
});
export type DebriefInput = z.input<typeof debriefInput>;

export interface Kept {
  id: number;
  isMine: boolean;
  what: string;
  /** "2026-12-31" */
  dueOn: string | null;
  isDone: boolean;
}
export interface Debrief {
  id: number;
  interviewId: number | null;
  pitchId: number | null;
  companyName: string;
  roleTitle: string;
  heldOn: string;
  met: string;
  questions: AskedThere[];
  wentWell: string;
  wouldChange: string;
  learned: string;
  liked: string;
  promises: Kept[];
}
/** An interview that was held and has no notes yet. */
export interface InterviewToWrite {
  id: number;
  companyName: string;
  roleTitle: string;
  heldOn: string;
  met: string;
}
/** Something promised whose day has come. */
export interface DuePromise extends Kept {
  debriefId: number;
  pitchId: number | null;
  companyName: string;
  roleTitle: string;
}
