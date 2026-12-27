import { APPLICATION_STAGES, type ApplicationStage, type WorkMode } from './constants';

/** Words, limits and shapes for the hiring side. Safe to import from client components. */

export { APPLICATION_STAGES, APPLY_METHODS, WORK_MODES } from './constants';
export type {
  ApplicationSource,
  ApplicationStage,
  ApplyMethod,
  MessageSide,
  WorkMode,
} from './constants';

export const STAGE_LABEL: Record<ApplicationStage, string> = {
  new: 'New',
  shortlisted: 'Shortlisted',
  interview: 'Interview',
  offer: 'Offer',
  hired: 'Hired',
  not_moving_forward: 'Not moving forward',
};

/** Nothing new is arranged in these: moving to one ends the interviews of the application. */
export const CLOSED_STAGES: ApplicationStage[] = ['hired', 'not_moving_forward'];

/** Stages the candidate is told about. Moving someone back to "New" is not one. */
export const CANDIDATE_VISIBLE_STAGES: ApplicationStage[] = [
  'shortlisted',
  'interview',
  'offer',
  'hired',
  'not_moving_forward',
];

/**
 * What the candidate reads on their tracker for each stage. Neutral, and written by us:
 * never a hiring note, never a reason.
 */
export const STAGE_NOTICE: Record<Exclude<ApplicationStage, 'new'>, string> = {
  shortlisted: 'The hiring team shortlisted your application.',
  interview: 'The hiring team moved your application to the interview stage.',
  offer: 'The hiring team moved your application to the offer stage.',
  hired: 'The hiring team marked this application as hired.',
  not_moving_forward: 'The hiring team is not moving forward with your application.',
};

export const WORK_MODE_LABEL: Record<WorkMode, string> = {
  remote: 'Remote',
  hybrid: 'Hybrid',
  onsite: 'On site',
};

export const emptyStageCounts = (): Record<ApplicationStage, number> =>
  Object.fromEntries(APPLICATION_STAGES.map((stage) => [stage, 0])) as Record<
    ApplicationStage,
    number
  >;

/** Roles one hiring user may post in 24 hours. */
export const ROLE_POSTS_PER_DAY = 20;
/** Messages one person may send in application threads in 24 hours. */
export const THREAD_MESSAGES_PER_DAY = 60;
/** Notes one hiring user may write in 24 hours. */
export const NOTES_PER_DAY = 200;
/** Emails a candidate gets in 24 hours about stage moves of one application. The tracker shows every move. */
export const STAGE_NOTICES_PER_DAY = 3;
/** This many on one page, the newest first. A link leads to the older ones. */
export const NOTES_SHOWN = 100;
export const MESSAGES_SHOWN = 100;
/** The newest this many are shown. The screen says so when a list is that long. */
export const ROLE_APPLICATIONS_SHOWN = 500;
/** Across every role: the ones that need the company come first, so they are never cut. */
export const APPLICANTS_SHOWN = 500;
export const CONVERSATIONS_SHOWN = 200;
export const MESSAGE_LIMIT = 4000;
export const NOTE_LIMIT = 4000;
export const DESCRIPTION_LIMIT = 20_000;
export const MAX_SKILLS = 20;

/**
 * A work email proves a job on the day it is checked. After this many days it has to be
 * checked again, so someone who left the company does not keep its candidates.
 */
export const WORK_EMAIL_RECHECK_DAYS = 90;
/** How long before that the hiring screens start asking. */
export const WORK_EMAIL_RECHECK_NOTICE_DAYS = 14;

/** For the candidate: the same words as for an interview or offer of a company on hold. */
export const THREAD_ON_HOLD =
  'This conversation is on hold while Rolish checks the company’s details. You can still read it.';
