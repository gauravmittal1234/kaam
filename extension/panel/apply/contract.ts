/**
 * The contract between the queue of approved applications and the runner in the person's own
 * browser: docs/plans/apply-agent.md. It stands apart from the panel's own contract, which the
 * extension copies byte for byte. No password, cookie or page of a site is part of it.
 */
import { z } from 'zod';

export const RUNNER_SITES = ['greenhouse', 'lever', 'ashby', 'naukri'] as const;
export type RunnerSite = (typeof RUNNER_SITES)[number];

export const TASK_STATES = [
  'approved',
  'running',
  'submitting',
  'applied',
  'needs_you',
  'unconfirmed',
  'stopped',
] as const;
export type TaskState = (typeof TASK_STATES)[number];

export const NEEDS = [
  'sign_in',
  'captcha',
  /** A one-time code, by email or phone. */
  'code',
  'question',
  'changed_page',
  /** The job is applied for on a site that is not one of these. */
  'other_site',
  'blocked',
] as const;
export type Need = (typeof NEEDS)[number];

/** How long one browser may keep an application. */
export const LEASE_MS = 10 * 60_000;

/** Sites this version does not know are left out, so an older or newer extension still works. */
export const nextRequestSchema = z.object({ sites: z.array(z.string().max(40)).max(30) });

const questionSchema = z.object({
  question: z.string().trim().min(1).max(500),
  options: z.array(z.string().trim().min(1).max(200)).max(60).optional(),
});
export type FormQuestion = z.infer<typeof questionSchema>;

export const nextResponseSchema = z.object({
  task: z
    .object({
      id: z.number().int().positive(),
      site: z.enum(RUNNER_SITES),
      url: z.url(),
      title: z.string(),
      company: z.string(),
      resume: z.object({ name: z.string(), url: z.url() }),
      fields: z.record(z.string(), z.string()),
      answers: z.array(z.object({ question: z.string(), answer: z.string() })),
      leaseUntil: z.iso.datetime(),
      /** `submitting` was reported for it before. Its first button is never pressed again. */
      resumed: z.boolean().optional(),
    })
    .nullable(),
});
export type NextTask = NonNullable<z.infer<typeof nextResponseSchema>['task']>;

export const reportSchema = z.discriminatedUnion('state', [
  z.object({
    state: z.literal('needs_you'),
    reason: z.enum(NEEDS),
    questions: z.array(questionSchema).max(30).optional(),
  }),
  /** Before the last press. Press only after this was answered with success. */
  z.object({ state: z.literal('submitting') }),
  /** `proof`: the site's own words that it has the application. */
  z.object({ state: z.literal('applied'), proof: z.string().trim().min(1).max(500) }),
  z.object({ state: z.literal('unconfirmed') }),
  z.object({ state: z.literal('stopped') }),
]);
export type Report = z.infer<typeof reportSchema>;
