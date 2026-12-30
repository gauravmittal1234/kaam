/**
 * The contract between the queue of approved applications and the runner in the person's own
 * browser: docs/plans/apply-agent.md. It stands apart from the panel's own contract, which the
 * extension copies byte for byte. No password, cookie or page of a site is part of it.
 */
import { z } from 'zod';

/** Companies' own forms. They need no account. */
export const COMPANY_SITES = ['greenhouse', 'lever', 'ashby'] as const;
/** Job portals, where the person is signed in in their own Chrome. */
export const PORTAL_SITES = [
  'naukri',
  'linkedin',
  'indeed',
  'foundit',
  'shine',
  'timesjobs',
  'instahyre',
  'hirist',
  'iimjobs',
  'cutshort',
  'apna',
  'internshala',
  'wellfound',
  'workindia',
  'glassdoor',
] as const;
export const RUNNER_SITES = [...COMPANY_SITES, ...PORTAL_SITES] as const;
export type PortalSite = (typeof PORTAL_SITES)[number];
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
  /** A one-time code. */
  'code',
  'question',
  /** The form is filled in and left open: the person presses send. */
  'send',
  /** The runner has no recipe for this site: the person fills it in and sends it. */
  'by_hand',
  /** The job is applied for on another site. */
  'other_site',
  'changed_page',
  /** The site says stop, warns, or says that a limit is reached. */
  'blocked',
] as const;
export type Need = (typeof NEEDS)[number];

/** How long one browser may keep an application. */
export const LEASE_MS = 10 * 60_000;

/** The sites that Chrome lets this browser open. Those this version does not know are left out, so an older or newer extension still works. */
export const nextRequestSchema = z.object({ sites: z.array(z.string().max(40)).max(40) });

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
      /** False: fill in the form, leave it open, and report `needs_you` with `send`. */
      mayPress: z.boolean(),
      /** `submitting` was reported before: carry on with what it asks, never press Apply again. */
      resumed: z.boolean(),
    })
    .nullable(),
});
export type NextTask = NonNullable<z.infer<typeof nextResponseSchema>['task']>;

/** `off`: not chosen, or switched off by the person. `blocked`: the site said stop. */
export const STOPS = ['off', 'blocked', 'limit', 'sign_in', 'send'] as const;

const listedSchema = z.object({
  id: z.number().int().positive(),
  site: z.enum(RUNNER_SITES),
  title: z.string(),
  company: z.string(),
});
export const listRequestSchema = z.object({});
export const listResponseSchema = z.object({
  /** Approved and in line. */
  waiting: z.array(listedSchema),
  needsYou: z.array(
    listedSchema.extend({ reason: z.enum(NEEDS), questions: z.array(questionSchema) }),
  ),
  /** Every site, as it stands for this person. Chrome's own permission comes on top. */
  sites: z.array(
    z.object({
      site: z.enum(RUNNER_SITES),
      /** Switched on in Rolish, which is the only switch. */
      isOn: z.boolean(),
      perDay: z.number().int(),
      usedToday: z.number().int(),
      mayPress: z.boolean(),
      /** Why nothing goes there now. Null: nothing stands in the way. */
      stopped: z.enum(STOPS).nullable(),
    }),
  ),
});
export type RunnerList = z.infer<typeof listResponseSchema>;

/** The site whose form it is, when the job led on from a portal to a page of another one. */
const appliedOn = z.enum(RUNNER_SITES).optional();

export const reportSchema = z.discriminatedUnion('state', [
  z.object({
    state: z.literal('needs_you'),
    reason: z.enum(NEEDS),
    questions: z.array(questionSchema).max(30).optional(),
    appliedOn,
  }),
  /** Before the last press. Press only after this was answered with success. */
  z.object({ state: z.literal('submitting'), appliedOn }),
  /** `proof`: the site's own words that it has the application. */
  z.object({
    state: z.literal('applied'),
    proof: z.string().trim().min(1).max(500),
    appliedOn,
  }),
  /** The person says that they sent it. The site has not said so. */
  z.object({ state: z.literal('sent_by_person'), appliedOn }),
  z.object({ state: z.literal('unconfirmed') }),
  z.object({ state: z.literal('stopped') }),
]);
export type Report = z.infer<typeof reportSchema>;
