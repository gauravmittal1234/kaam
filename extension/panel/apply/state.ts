import type { Need, NextTask, Report, RunnerSite } from './contract';
import type { Question } from './match';
import type { Detail } from './messages';
import { APPLY_SITES, type PlaceKey } from './sites';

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
  site: RunnerSite;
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

/** Why nothing starts by itself: they pressed Stop, or a page in front waits for them. */
export type Pause = 'stop' | 'you' | null;

export const KEYS = {
  run: 'apply:run',
  past: 'apply:past',
  asked: 'apply:asked',
  /** On this computer, kept when the browser closes. */
  pause: 'apply:pause',
  sites: 'apply:sites',
  gone: 'apply:gone',
  /** Sites on which one has been confirmed in this browser. */
  proven: 'apply:proven',
  /** How many went out today. */
  sent: 'apply:sent',
} as const;

/** The switches that are on, and when that was chosen. */
export type SiteChoices = Partial<Record<PlaceKey, string>>;
/** Pressed, and Rolish has not yet heard how it ended. Never to be opened again. */
export type Gone = Record<string, { at: number; proof: string | null }>;

export type Proven = Partial<Record<RunnerSite, number>>;
export type Sent = Partial<Record<RunnerSite, { day: string; count: number }>>;
/** A day in India. */
export const dayOf = (now: number) => new Date(now + 5.5 * 60 * 60_000).toISOString().slice(0, 10);
export const sentToday = (sent: Sent, site: RunnerSite, now: number): number =>
  sent[site]?.day === dayOf(now) ? (sent[site]?.count ?? 0) : 0;
export const isEnough = (sent: Sent, site: RunnerSite, now: number): boolean =>
  sentToday(sent, site, now) >= APPLY_SITES[site].perDay;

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
  ['captcha', 'code', 'sign_in', 'blocked', 'send'].includes(report.reason);

export const pastOf = (run: Run, outcome: Outcome, now: number): Past => {
  const { report, detail, form } = outcome;
  return {
    id: run.task.id,
    site: run.site,
    title: run.task.title,
    company: run.task.company,
    at: now,
    tabId: run.tabId,
    state: report.state === 'submitting' ? 'unconfirmed' : report.state,
    ...(report.state === 'needs_you'
      ? { reason: report.reason, questions: report.questions ?? [] }
      : {}),
    ...(detail ? { detail } : {}),
    ...(form ? { form } : {}),
  };
};
