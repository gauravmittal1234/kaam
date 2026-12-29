import { z } from 'zod';

/** Shapes and limits of a practice interview. Safe to import from client components. */

export const KINDS = ['recruiter', 'hiring_manager', 'skills', 'mixed'] as const;
export type PracticeKind = (typeof KINDS)[number];
export const KIND_LABEL: Record<PracticeKind, string> = {
  recruiter: 'First call with a recruiter',
  hiring_manager: 'Hiring manager',
  skills: 'Skills for the job',
  mixed: 'A bit of everything',
};
/** Who asks, in the words over a question. */
export const ASKER: Record<PracticeKind, string> = {
  recruiter: 'Recruiter',
  hiring_manager: 'Hiring manager',
  skills: 'Someone from the team',
  mixed: 'Interviewer',
};
export const KIND_ABOUT: Record<PracticeKind, string> = {
  recruiter: 'Your story, why you are looking, notice period and pay',
  hiring_manager: 'What you did, how you did it, and what came of it',
  skills: 'How you would do the work itself',
  mixed: 'Some of each, as in a single long round',
};

export const LENGTHS = [3, 5, 8] as const;
/** About what a question takes, with a breath between them. */
export const MINUTES_EACH = 2.5;

export const QUESTION_KINDS = [
  'intro',
  'cv',
  'role',
  'company',
  'behaviour',
  'tough',
  'logistics',
] as const;
export type AskedKind = (typeof QUESTION_KINDS)[number];
export const ASKED_LABEL: Record<AskedKind, string> = {
  intro: 'About you',
  cv: 'Your work so far',
  role: 'Doing this job',
  company: 'This company',
  behaviour: 'How you work',
  tough: 'Hard ones',
  logistics: 'Notice and pay',
};

/** Practice interviews one person may start in 24 hours. */
export const SESSIONS_PER_DAY = 6;
/** Answers written down in 24 hours, tries again included. */
export const ANSWERS_PER_DAY = 60;
/** How often one session may be read: the first time, and after answers were changed. */
export const READS_PER_SESSION = 12;
export const MAX_SECONDS = 180;
export const SECONDS_SLACK = 5;
/** Three minutes at 32 kbit/s is 0.7 MB. A browser that takes no notice of the rate gets room. */
export const ANSWER_BYTES = 4 * 1024 * 1024;
export const TYPED_MAX_CHARS = 4000;
export const BODY_MAX_CHARS = 6000;

export interface Note {
  text: string;
  /** Where the line is from, in the words shown beside it. */
  from: 'prep' | 'resume' | 'shape';
}
export const notesSchema = z.array(
  z.object({ text: z.string(), from: z.enum(['prep', 'resume', 'shape']) }),
);

export type AnswerStatus = 'waiting' | 'answered' | 'skipped' | 'deleted';

/** A part of the stronger version, and what it rests on. */
export const strongerPartSchema = z.object({
  text: z.string(),
  from: z.enum(['answer', 'resume', 'link']),
  quote: z.string(),
});
export type StrongerPart = z.infer<typeof strongerPartSchema>;

export const reviewSchema = z.object({
  answered: z.enum(['yes', 'partly', 'no']),
  /** Their own words that are the example or the result. Empty: none was found in the answer. */
  example: z.string(),
  result: z.string(),
  worked: z.string(),
  change: z.string(),
  stronger: z.array(strongerPartSchema),
  /** Set when the words were corrected after this was written. */
  isOld: z.boolean().default(false),
});
export type Review = z.infer<typeof reviewSchema>;

export interface PracticeAnswer {
  id: number;
  position: number;
  isFollowUp: boolean;
  question: string;
  kind: AskedKind;
  key: string;
  notes: Note[];
  status: AnswerStatus;
  body: string | null;
  isSpoken: boolean;
  seconds: number | null;
  isCorrected: boolean;
  review: Review | null;
}

export type SessionStatus = 'open' | 'reviewing' | 'ready' | 'failed';
export interface PracticeSession {
  id: number;
  prepId: number | null;
  companyName: string | null;
  roleTitle: string | null;
  kind: PracticeKind;
  isVoice: boolean;
  status: SessionStatus;
  readCount: number;
  createdAt: Date;
  finishedAt: Date | null;
  /** In the order they were asked; a follow-up right after its question. */
  answers: PracticeAnswer[];
  /** Earlier tries at a question, oldest first. */
  earlier: PracticeAnswer[];
}
