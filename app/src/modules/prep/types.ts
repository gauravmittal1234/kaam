import { z } from 'zod';

/**
 * Shapes for interview preparation. Safe to import from client components.
 *
 * All text in a brief or a pack was written by the AI from outside sources: show it as text.
 */

export const LIMITS = {
  companyName: 200,
  roleTitle: 300,
  website: 300,
  jobText: 20_000,
  aboutInterview: 1000,
} as const;
/** Packs one candidate may ask for in 24 hours, including fresh ones for the same interview. */
export const PREPS_PER_DAY = 5;
/** How long what was found about a company is used again before it is looked up afresh. */
export const BRIEF_FRESH_DAYS = 14;
/** The same for one with a part missing: a few hours, then somebody's next try repairs it. */
export const PARTIAL_FRESH_DAYS = 0.25;

/**
 * The AI is told the length, but is only refused at twice that: one long line must not cost
 * everything else that came with it.
 */
const maybe = (max: number) =>
  z
    .string()
    .trim()
    .max(max * 2)
    .describe(`At most ${max} characters`);
const text = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max * 2)
    .describe(`At most ${max} characters`);
/** Numbers of the brief's sources, counted from 1. */
const cites = z.array(z.number().int());

// --- the company, as publicly known ----------------------------------------------

export const FACT_KINDS = ['reported', 'management', 'press', 'estimate'] as const;
export type FactKind = (typeof FACT_KINDS)[number];

const factSchema = z.object({
  text: text(900),
  kind: z.enum(FACT_KINDS),
  /** The date or period it is about, e.g. "FY26". Empty when the source gives none. */
  when: maybe(80),
  sources: cites,
});
export type Fact = z.infer<typeof factSchema>;

export const briefBusinessSchema = z.object({
  /** False: the sources may be about another company of a similar name. */
  isRightCompany: z.boolean(),
  summary: z.object({ text: text(900), sources: cites }),
  listing: z.enum(['listed', 'private', 'part_of_group', 'unknown']),
  thesis: z.object({ text: text(1200), sources: cites }),
  business: z.array(factSchema),
  competitors: z.array(z.object({ name: text(120), difference: text(600), sources: cites })),
  money: z.array(factSchema),
  moneyTable: z.object({
    unit: maybe(60),
    periods: z.array(maybe(40)),
    rows: z.array(z.object({ label: text(80), values: z.array(maybe(40)) })),
    sources: cites,
  }),
});

export const briefNowSchema = z.object({
  news: z.array(
    z.object({ date: maybe(60), text: text(900), whyItMatters: text(700), sources: cites }),
  ),
  projects: z.array(
    z.object({
      name: text(160),
      state: z.enum(['on_track', 'late', 'done', 'planned', 'not_known']),
      detail: text(900),
      sources: cites,
    }),
  ),
  people: z.array(
    z.object({
      name: text(120),
      role: text(160),
      background: maybe(700),
      caresAbout: maybe(700),
      sources: cites,
    }),
  ),
  risks: z.array(factSchema),
  interviewReports: z.array(factSchema),
  gaps: z.array(text(400)),
});

export const briefSchema = briefBusinessSchema.extend(briefNowSchema.shape);
export type CompanyBrief = z.infer<typeof briefSchema>;

export const sourcesSchema = z.array(
  z.object({ url: z.string(), title: z.string(), quote: z.string() }),
);
export type PrepSource = z.infer<typeof sourcesSchema>[number];

// --- the candidate's own pack ----------------------------------------------------

export const ANCHORS = ['cv', 'job', 'company'] as const;
/** What something rests on: a line of the CV or the job description, or the brief's sources. */
const anchorShape = {
  /** Copied exactly from the CV or the job description; empty for the company. */
  quote: maybe(600),
  sources: cites,
};
const anchorSchema = z.object({ from: z.enum(ANCHORS), ...anchorShape });
export type Anchor = z.infer<typeof anchorSchema>;

const pointSchema = z.object({
  text: text(900),
  /** "advice": how to say it, resting on nothing in particular. */
  from: z.enum([...ANCHORS, 'advice']),
  ...anchorShape,
});
export type Point = z.infer<typeof pointSchema>;

export const ROUNDS = ['recruiter', 'hiring_manager', 'peer', 'leadership'] as const;
export type Round = (typeof ROUNDS)[number];

export const startSchema = z.object({
  /** Empty when what was written could not be stood behind. */
  oneThing: maybe(600),
  essentials: z.array(pointSchema),
  whyCompany: z.array(pointSchema),
  whyYou: z.array(pointSchema),
  intro: z.array(pointSchema),
  gaps: z.array(z.object({ gap: text(500), anchor: anchorSchema, howToHandle: text(900) })),
  rounds: z.array(
    z.object({ round: z.enum(ROUNDS), looksFor: text(700), howToShowIt: z.array(pointSchema) }),
  ),
});

export const QUESTION_KINDS = ['cv', 'role', 'company', 'behaviour', 'tough'] as const;
export type QuestionKind = (typeof QUESTION_KINDS)[number];

export const questionsSchema = z.object({
  questions: z.array(
    z.object({
      kind: z.enum(QUESTION_KINDS),
      question: text(600),
      anchor: anchorSchema,
      whyAsked: text(700),
      answer: z.array(pointSchema),
      followUp: text(600),
      trap: text(600),
    }),
  ),
});
export type PrepQuestion = z.infer<typeof questionsSchema>['questions'][number];

export const askSchema = z.object({
  ask: z.array(
    z.object({
      to: z.enum(ROUNDS),
      question: text(700),
      anchor: anchorSchema,
      whyItIsSharp: text(700),
      goodAnswer: text(700),
      warningSign: text(700),
    }),
  ),
});
export type AskQuestion = z.infer<typeof askSchema>['ask'][number];

export const OPERATIONS = ['multiply', 'divide', 'add', 'subtract'] as const;
export const practiceSchema = z.object({
  /** How likely an estimate or a case is for this role, and what in the job says so. */
  likelihood: maybe(700),
  guesstimates: z.array(
    z.object({
      question: text(500),
      anchor: anchorSchema,
      whyThisOne: text(600),
      inputs: z.array(
        z.object({
          id: text(12),
          label: text(200),
          value: z.number(),
          unit: maybe(40),
          basis: z.enum(['source', 'assumption']),
          reason: text(500),
          sources: cites,
        }),
      ),
      steps: z.array(
        z.object({
          id: text(12),
          label: text(300),
          left: text(12),
          operation: z.enum(OPERATIONS),
          right: text(12),
          unit: maybe(40),
        }),
      ),
      soundness: maybe(800),
      goDeeper: maybe(700),
    }),
  ),
  cases: z.array(
    z.object({
      title: text(200),
      prompt: text(1200),
      anchor: anchorSchema,
      known: z.array(pointSchema),
      approach: z.array(z.object({ step: text(200), detail: text(900) })),
      strongAnswer: text(1200),
      pushback: z.array(text(500)),
    }),
  ),
});
export type Practice = z.infer<typeof practiceSchema>;
export type PrepCase = Practice['cases'][number];
/** A guesstimate whose sums were worked out here, not by the AI. */
const workedSchema = practiceSchema.shape.guesstimates.element.extend({
  results: z.array(z.number()),
});
export type Guesstimate = z.infer<typeof workedSchema>;

export const packSchema = z.object({
  start: startSchema,
  questions: questionsSchema.shape.questions,
  ask: askSchema.shape.ask,
  practice: practiceSchema.extend({ guesstimates: z.array(workedSchema) }),
});
export type PrepPack = z.infer<typeof packSchema>;

// --- what the screens get --------------------------------------------------------

export interface PrepSummary {
  id: number;
  companyName: string;
  roleTitle: string;
  status: 'researching' | 'writing' | 'ready' | 'failed';
  startsAt: Date | null;
  writtenAt: Date | null;
}

/** In the list of a person's packs. */
export interface PrepListItem extends PrepSummary {
  /** The company of its role or its interview. Null: one that is not on Rolish. */
  companyId: number | null;
}

export interface PrepView extends PrepSummary {
  roleId: number | null;
  companyId: number | null;
  failure: string | null;
  aboutInterview: string;
  hasJobText: boolean;
  /** Null until the first pack is written. Kept while a fresh one is being made. */
  ready: {
    pack: PrepPack;
    brief: CompanyBrief;
    sources: PrepSource[];
    researchedAt: Date;
  } | null;
}
