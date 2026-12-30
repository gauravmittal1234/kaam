import type { Need, NextTask, Report, RunnerSite } from './contract';
import type { Question } from './match';
import type { Detail, FormFile } from './messages';

/**
 * What the runner remembers. Chrome puts the worker to sleep after half a minute, so all of it is
 * in Chrome's storage and nothing important is only in memory.
 *
 *   opening → filling → asking → pressed → telling
 *
 * `leaving`: from a portal to the company's own page, where it begins again with `opening`.
 * `asking`: "submitting" is on its way to Rolish and nothing has been pressed. `pressed` is
 * written before the page is told to press, and there is no way back from it to filling: that is
 * what makes a second press impossible.
 */
export type Step = 'opening' | 'filling' | 'leaving' | 'asking' | 'pressed' | 'telling';

export interface Outcome {
  report: Report;
  detail?: Detail;
  form?: string;
}
export interface Run {
  task: NextTask;
  /** Where the form is. Not the task's own site when a portal sends people to the company. */
  site: RunnerSite;
  /** Null until Chrome has opened it. */
  tabId: number | null;
  step: Step;
  /** When this step began. */
  at: number;
  /** How often a page of this run asked what to do before the press. Resumed: whether it did. */
  fills: number;
  /** After the press: when we stop waiting for the site's confirmation. */
  until: number;
  /** After the press the site asked for something only the person can do. */
  waits: 'captcha' | 'code' | null;
  /** The form took the resume, on this page or one before it. */
  isAttached: boolean;
  /** A step of the form waits for their hand. */
  isWaiting: boolean;
  /** The portal's tab, while the company's page opens. */
  fromTab: number | null;
  /** They pressed Stop. Before the press it ends the run, after it the queue. */
  isStopping: boolean;
  outcome: Outcome | null;
}

/** One that ended here, for the panel. Kept until the browser closes. */
export interface Past {
  id: number;
  /** Where the form is or was. */
  site: RunnerSite;
  /** Set when that is not the site of the job: a portal led on to it. */
  appliedOn?: RunnerSite;
  /** They told us that they sent it. The site did not. */
  isTheirWord?: true;
  title: string;
  company: string;
  at: number;
  tabId: number | null;
  state: 'applied' | 'needs_you' | 'unconfirmed' | 'stopped';
  reason?: Need;
  detail?: Detail;
  questions?: Question[];
  /** How the form is built, to copy for us when a page has changed. */
  form?: string;
}

/**
 * A job on a site whose form we do not know. The person applies there, and the pages they come
 * through are helped. It holds what may go into a form, so it ends with the last of its tabs.
 */
export interface Help {
  id: number;
  title: string;
  company: string;
  /** The page in front may be the company's own by now. */
  site: RunnerSite;
  fields: NextTask['fields'];
  answers: NextTask['answers'];
  resume: FormFile | null;
  tabs: number[];
  /** Their last press on something like "Apply" or "Next", and how many fields were filled in. */
  pressed: { at: number; isSend: boolean; tabId: number } | null;
  filled: number;
}

/** Why nothing starts by itself: they pressed Stop, or a page in front waits for them. */
export type Pause = 'stop' | 'you' | null;

export const KEYS = {
  run: 'apply:run',
  past: 'apply:past',
  asked: 'apply:asked',
  help: 'apply:help',
  /** On this computer, kept when the browser closes. */
  pause: 'apply:pause',
  /** How each site stands in Rolish, as it last said. Counts and switches are kept there alone. */
  on: 'apply:on',
  gone: 'apply:gone',
} as const;

/** Pressed, and Rolish has not yet heard how it ended. Never to be opened again. */
export type Gone = Record<string, { at: number; proof: string | null; appliedOn?: RunnerSite }>;

declare const __CONFIRM_SECONDS__: number | undefined;
export const SECOND = 1000;
export const LIMITS = {
  opening: 60 * SECOND,
  filling: 4 * 60 * SECOND,
  /** For the site to say that it has the application. */
  confirming:
    // A shorter wait in the build for tests only.
    (typeof __CONFIRM_SECONDS__ === 'number' ? __CONFIRM_SECONDS__ : 60) * SECOND,
  /** For the company's page to open. */
  leaving: (typeof __CONFIRM_SECONDS__ === 'number' ? __CONFIRM_SECONDS__ : 25) * SECOND,
  /** For the page behind their press on "Apply" to open. */
  led: 30 * SECOND,
  /** To open the page of one that was pressed before. */
  resuming: 2 * 60 * SECOND,
  /** The same, while a CAPTCHA or a code waits for the person. */
  person: 8 * 60 * SECOND,
  /** The lease must outlast a press by at least this much. */
  margin: 30 * SECOND,
  /** A long form may be a page for each step. Time ends it too. */
  fills: 10,
  past: 12,
  idle: 5 * 60 * SECOND,
} as const;

/** What time alone ends. Null: nothing yet. */
export function overdue(run: Run, now: number): Outcome | null {
  const late = now - run.at;
  if (run.step === 'opening' || run.step === 'filling') {
    const isLate = late > LIMITS[run.step] || now > Date.parse(run.task.leaseUntil);
    return isLate
      ? { report: { state: 'needs_you', reason: 'changed_page' }, detail: 'slow' }
      : null;
  }
  if (run.step === 'leaving') {
    return late > LIMITS.leaving ? { report: { state: 'needs_you', reason: 'other_site' } } : null;
  }
  return run.step === 'pressed' && now > run.until ? { report: { state: 'unconfirmed' } } : null;
}

/** The page in front waits for the person, so no other one is opened over it. */
export const holds = ({ report }: Outcome): boolean =>
  report.state === 'needs_you' &&
  ['captcha', 'code', 'sign_in', 'blocked', 'send', 'by_hand'].includes(report.reason);

/** What Rolish has to know when a portal led on to a page of another system: whose form it is. */
export const elsewhere = ({ site, task }: Run): { appliedOn?: RunnerSite } =>
  site === task.site ? {} : { appliedOn: site };

const stateOf = ({ state }: Report): Past['state'] =>
  state === 'submitting' ? 'unconfirmed' : state === 'sent_by_person' ? 'applied' : state;

export const pastOf = (run: Run, outcome: Outcome, now: number): Past => {
  const { report, detail, form } = outcome;
  return {
    id: run.task.id,
    site: run.site,
    ...elsewhere(run),
    title: run.task.title,
    company: run.task.company,
    at: now,
    tabId: run.tabId,
    state: stateOf(report),
    ...(report.state === 'needs_you'
      ? { reason: report.reason, questions: report.questions ?? [] }
      : {}),
    ...(detail ? { detail } : {}),
    ...(form ? { form } : {}),
  };
};
