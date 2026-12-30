/**
 * The contract between the side panel and the Rolish server. The app and the extension each
 * hold this file, byte for byte (`contract-copy.test.ts`).
 *
 * What the panel sends of a page is what the person sees in it and can correct: a job, or
 * somebody's public name, title and profile address. A page that is neither is never sent.
 * Everything travels in the body of a POST, never in a URL, because URLs end up in logs.
 */
import { z } from 'zod';

const BASE = '/api/panel/v1';
export const PATHS = {
  pair: `${BASE}/pair`,
  revoke: `${BASE}/revoke`,
  today: `${BASE}/today`,
  look: `${BASE}/job/look`,
  open: `${BASE}/job/open`,
  saveJob: `${BASE}/job/save`,
  state: `${BASE}/job/state`,
  applied: `${BASE}/job/applied`,
  putPerson: `${BASE}/job/person`,
  closePerson: `${BASE}/job/person-close`,
  person: `${BASE}/person`,
  savePerson: `${BASE}/save`,
  message: `${BASE}/message`,
  answers: `${BASE}/answers`,
  pay: `${BASE}/answers/pay`,
  resume: `${BASE}/answers/resume`,
} as const;

/** The Rolish page that shows the pairing code. */
export const CONNECT_PAGE = '/network/side-panel';

export const LIMITS = {
  pairingCodeLength: 8,
  pairingCodeTtlSeconds: 600,
  /** Wrong codes allowed per network address in ten minutes. */
  pairingAttempts: 5,
  tokenTtlDays: 90,
  /** Requests from one person's browsers in an hour. */
  asksPerHour: 400,
  jobs: 5,
  companies: 200,
  /** What is read of a page's text. */
  jobText: 30_000,
  minJobText: 40,
} as const;

export const ERROR_CODES = [
  'invalid_request', // 400, with a message that says what to correct
  'pairing_code_invalid', // 400
  'unauthorised', // 401
  'not_found', // 404
  'conflict', // 409, with a message that says why
  'pairing_locked', // 429
  'too_many', // 429
  'server_error', // 500
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];
export const errorResponseSchema = z.object({
  error: z.object({ code: z.enum(ERROR_CODES), message: z.string().max(300) }),
});

const id = z.number().int().positive().max(2_147_483_647);
/** YYYY-MM-DD, a day in India. */
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const text = (max: number) => z.string().max(max);

// --- connecting ---------------------------------------------------------------------------

/** Upper-case letters and digits without 0, O, 1, I. */
export const PAIRING_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{8}$/;
export const pairRequestSchema = z.object({
  code: z.string().regex(PAIRING_CODE_PATTERN),
  deviceLabel: z.string().min(1).max(60),
});
export type PairRequest = z.infer<typeof pairRequestSchema>;
export const pairResponseSchema = z.object({
  token: z.string().min(43).max(200),
  /** First name only. */
  accountLabel: z.string().min(1).max(80),
});
export type PairResponse = z.infer<typeof pairResponseSchema>;
export const revokeResponseSchema = z.object({ revoked: z.literal(true) });
export const nothingSchema = z.object({});
export const doneSchema = z.object({ done: z.literal(true) });

// --- jobs -----------------------------------------------------------------------------------

export const WORK_MODES = ['unstated', 'office', 'remote'] as const;
export const JOB_TYPES = ['unstated', 'full_time', 'part_time', 'contract', 'internship'] as const;

/** A job as read from the page and corrected by the person. Empty text: the page does not say. */
export const jobDraftSchema = z.object({
  title: text(200),
  company: text(120),
  /** "Pune; Mumbai" */
  places: text(400),
  workMode: z.enum(WORK_MODES),
  jobType: z.enum(JOB_TYPES),
  /** As written: "18 to 25 LPA". */
  pay: text(80),
  /** As written: "5 to 8 years". */
  experience: text(80),
  description: text(LIMITS.jobText),
  /** Where to apply, or the page itself. */
  link: text(1000),
  source: z.object({
    /** "Naukri", or the address of the site. */
    site: text(60).min(1),
    url: text(1000),
    /** Somebody's hiring post, not a job page. */
    isPost: z.boolean(),
    /** How the post says to apply, in its own words. */
    howToApply: text(600),
  }),
});
export type JobDraft = z.infer<typeof jobDraftSchema>;

export const RELATIONS = ['hiring_manager', 'recruiter', 'founder', 'word_in'] as const;
export type Relation = (typeof RELATIONS)[number];

export const personDraftSchema = z.object({
  relation: z.enum(RELATIONS),
  name: text(120),
  title: text(200),
  company: text(200),
  /** A public profile address, or empty. */
  profileUrl: text(400),
  email: text(255),
  /** The address stands in the post that is being saved. */
  isEmailFromPost: z.boolean(),
  note: text(500),
  remindOn: z.union([z.literal(''), day]),
});
export type PersonDraft = z.infer<typeof personDraftSchema>;

export const lookRequestSchema = z.object({ job: jobDraftSchema });
export const openRequestSchema = z.object({ roleId: id });
export const saveJobRequestSchema = z.object({
  job: jobDraftSchema,
  /** Who raised the hiring post, when the person wants them on the job. */
  poster: personDraftSchema.nullable(),
});
export const stateRequestSchema = z.object({
  roleId: id,
  state: z.enum(['saved', 'dismissed', 'new']),
});
export const appliedRequestSchema = z.object({
  roleId: id,
  /** Null: they did not apply after all. */
  on: day.nullable(),
  site: text(60),
});
export const putPersonRequestSchema = z.object({ roleId: id, person: personDraftSchema });
export const closePersonRequestSchema = z.object({
  personId: id,
  how: z.enum(['done', 'removed']),
});

const jobPerson = z.object({
  id,
  relation: z.enum(RELATIONS),
  name: z.string(),
  title: z.string().nullable(),
  profileUrl: z.string().nullable(),
  hasEmail: z.boolean(),
  note: z.string().nullable(),
  remindOn: z.string().nullable(),
  isDone: z.boolean(),
});
export type JobPerson = z.infer<typeof jobPerson>;

const reason = z.object({ kind: z.enum(['fit', 'gap', 'outside', 'note']), text: z.string() });

/** A job beside the person's own profile. The same shape before and after it is saved. */
export const jobViewSchema = z.object({
  /** The person's own record of this job. Null: not in Rolish. */
  job: z
    .object({
      roleId: id,
      title: z.string(),
      company: z.string(),
      state: z.enum(['new', 'saved', 'dismissed']),
      /** Only they see it. False: it is on Rolish for everybody. */
      isOwn: z.boolean(),
      isOpen: z.boolean(),
      /** "Saved from Naukri". Null: they did not save it from a page. */
      savedFrom: z.string().nullable(),
      applied: z.object({ on: day, site: z.string().nullable() }).nullable(),
      /** Their pitch for it, and where it stands: "Needs your review". */
      pitch: z.object({ id, label: z.string(), hasGone: z.boolean() }).nullable(),
      people: z.array(jobPerson).max(10),
    })
    .nullable(),
  /** A job on Rolish with the same title at the same company, which may be this one. */
  alike: z.object({ roleId: id, title: z.string(), company: z.string() }).nullable(),
  fit: z
    .object({
      score: z.number().int().min(0).max(100),
      isOutside: z.boolean(),
      reasons: z.array(reason).max(12),
    })
    .nullable(),
  /** Why there is no fit to show. */
  noFit: z.enum(['no_profile', 'no_preferences', 'little_text']).nullable(),
  /** People in the person's own network at this company. */
  known: z.object({
    total: z.number().int().min(0),
    people: z.array(z.object({ name: z.string(), position: z.string().nullable() })).max(3),
  }),
  company: z
    .object({
      /** The company's page in Rolish. Null: it is not on Rolish. */
      companyId: id.nullable(),
      openJobs: z.number().int().min(0),
      /** "Answered 14 of 20 people, usually within 4 days". Null: too few to say. */
      answers: z.string().nullable(),
    })
    .nullable(),
  cautions: z.array(z.object({ title: z.string(), text: z.string(), quote: z.string() })).max(8),
  /** The line in which the posting says it is over. */
  closedLine: z.string().nullable(),
});
export type JobView = z.infer<typeof jobViewSchema>;

// --- people ---------------------------------------------------------------------------------

const profileUrl = z.string().min(1).max(400);
export const personRequestSchema = z.object({
  profileUrl,
  /** The company on their profile, to find the person's own jobs there. May be empty. */
  company: text(200),
});
export const savePersonRequestSchema = z.object({
  profileUrl,
  /** Needed for somebody who is not in the network yet. */
  name: z.string().max(200).optional(),
  company: z.string().max(200),
  position: z.string().max(400).optional(),
});
export type SavePersonRequest = z.infer<typeof savePersonRequestSchema>;

const jobChoice = z.object({ roleId: id, title: z.string(), company: z.string() });
export type JobChoice = z.infer<typeof jobChoice>;
export const personResponseSchema = z.object({
  /** Null for somebody who is not in the candidate's network yet. */
  person: z
    .object({
      id,
      name: z.string(),
      companyName: z.string().nullable(),
      position: z.string().nullable(),
    })
    .nullable(),
  /** The jobs this person is on already. */
  on: z.array(jobPerson.extend({ job: jobChoice })).max(20),
  /** Jobs at this person's company: the candidate's own first, then others open on Rolish. */
  here: z.array(jobChoice).max(LIMITS.jobs),
  /** Their other jobs to choose from: saved ones and applications, newest first. */
  others: z.array(jobChoice).max(40),
});
export type PersonResponse = z.infer<typeof personResponseSchema>;

/** 'note' is short enough for a connection request. */
export const messageRequestSchema = z.object({
  name: text(120).min(1),
  relation: z.enum([...RELATIONS, 'network']),
  roleId: id.nullable(),
});
export type MessageRequest = z.infer<typeof messageRequestSchema>;
export const messageResponseSchema = z.object({ note: z.string(), message: z.string() });
export type MessageResponse = z.infer<typeof messageResponseSchema>;

// --- answers for forms ------------------------------------------------------------------------

export const answersRequestSchema = z.object({ roleId: id.nullable() });
export const answersResponseSchema = z.object({
  /** False: no profile is confirmed, so there is nothing to answer from. */
  isReady: z.boolean(),
  basics: z.array(z.object({ label: z.string(), value: z.string() })).max(16),
  skills: z.array(z.object({ name: z.string(), value: z.string(), where: z.string() })).max(24),
  /** The job the words below are for, and where they come from. */
  why: z
    .object({
      roleId: id,
      job: z.string(),
      text: z.string().nullable(),
      from: z.enum(['pitch', 'profile', 'none']),
    })
    .nullable(),
  /** The person's jobs, to choose which one to answer for. */
  jobs: z.array(jobChoice).max(40),
  hasResume: z.boolean(),
  hasPay: z.boolean(),
});
export type AnswersResponse = z.infer<typeof answersResponseSchema>;
export const payResponseSchema = z.object({
  items: z.array(z.object({ label: z.string(), value: z.string() })).max(2),
});

// --- today --------------------------------------------------------------------------------------

export const todayResponseSchema = z.object({
  /** Applications sent this week, and the goal they set. */
  week: z.object({ sent: z.number().int().min(0), goal: z.number().int().min(1) }),
  /** What waits, most pressing first. `href` is a path on Rolish. */
  steps: z
    .array(
      z.object({
        key: z.string(),
        icon: z.string(),
        title: z.string(),
        about: z.string(),
        when: z.string().nullable(),
        isUrgent: z.boolean(),
        action: z.string(),
        href: z.string().regex(/^\/(?!\/)/),
      }),
    )
    .max(12),
  moreSteps: z.number().int().min(0),
  /** People on jobs whose day to be reminded of has come. */
  people: z.array(jobPerson.extend({ job: jobChoice })).max(20),
  /** Saved jobs without a pitch or an application, newest first. */
  saved: z.array(jobChoice.extend({ savedFrom: z.string().nullable() })).max(10),
  savedTotal: z.number().int().min(0),
});
export type TodayResponse = z.infer<typeof todayResponseSchema>;
