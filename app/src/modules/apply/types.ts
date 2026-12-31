import { z } from 'zod';
import type { MoneyRange } from '@/lib/rupees';
import type { ResumeSource } from '@/modules/resumes';
import type { Need, RunnerSite, TaskState } from './runner-contract';

/** Shapes and limits of "Ready to apply". Safe to import from client components. */

/** AI writing a day for one person: a resume, or a cover note. After that, their own words. */
export const RUNS_PER_DAY = 20;
/** Chosen at once. More than a person can send in an evening helps nobody. */
export const MOST_AT_ONCE = 10;
/** Jobs that emails may bring in a day. */
export const FINDS_PER_DAY = 100;
export const NOTE_MAX = 2000;
export const WHY_TYPED_MAX = 1000;

export interface Change {
  where: string;
  before: string;
  after: string;
}

export type ReadyState = 'get' | 'ready' | 'applied';

export interface ReadyRow {
  roleId: number;
  title: string;
  companyId: number;
  companyName: string;
  place: string;
  /** Why it fits, in one line. */
  why: string;
  /** "Company’s page", or the name of the job site it is applied for on. */
  where: string;
  /** Null: the posting states none. */
  pay: MoneyRange | null;
  /** How well it fits, out of 100. Null: applied already, or outside what they want. */
  score: number | null;
  /** Every site this job came from or is on, by its key. */
  sites: string[];
  state: ReadyState;
  /** Rolish can send it there once they approve. Null: they send it themself. */
  sendsOn: RunnerSite | null;
  /** An application they approved, and where it stands. */
  task: { id: number; state: TaskState; reason: Need | null } | null;
  /** They opened it from here and have not said whether they applied. */
  isOpened: boolean;
  /** Only its title, company and place are known. */
  isBare: boolean;
  appliedOn: string | null;
  pitchId: number | null;
  /** The site's own email moved it to Applied, and nobody has looked at that yet. */
  isFromReceipt: boolean;
}

export interface FormAnswer {
  key: string;
  label: string;
  /** Null: forms ask for it, and it is not filled in yet. */
  value: string | null;
}

export interface ReadyApplication {
  resume: ResumeSource;
  changes: Change[];
  madeBy: 'ai' | 'own';
  why: string;
  note: string;
  isOpened: boolean;
  /** A fingerprint of the resume, the answer and the note: what an approval is for. */
  version: string;
  /** The profile has changed since. */
  isOld: boolean;
}

const text = z.string().max(20_000);
const optional = text.nullable();
const year = z.number().int().nullable();
/** Checked on the way out, like anything read back as JSON. */
export const storedResumeSchema = z.object({
  resume: z.object({
    fullName: text,
    headline: optional,
    location: optional,
    summary: optional,
    experience: z.array(
      z.object({
        company: text,
        title: text,
        location: optional,
        startYear: year,
        startMonth: year,
        endYear: year,
        endMonth: year,
        isCurrent: z.boolean(),
        highlights: z.array(text),
      }),
    ),
    education: z.array(
      z.object({
        institution: text,
        degree: optional,
        fieldOfStudy: optional,
        startYear: year,
        endYear: year,
      }),
    ),
    skills: z.array(text),
  }),
  changes: z.array(z.object({ where: text, before: text, after: text })),
});
