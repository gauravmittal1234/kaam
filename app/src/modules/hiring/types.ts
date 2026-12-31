import { APPLICATION_STAGES, type ApplicationStage } from './constants';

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
 * never a private note, never a reason. A decline can carry a line of the team's own below it.
 */
export const STAGE_NOTICE: Record<Exclude<ApplicationStage, 'new'>, string> = {
  shortlisted: 'The hiring team shortlisted your application.',
  interview: 'The hiring team moved your application to the interview stage.',
  offer: 'The hiring team moved your application to the offer stage.',
  hired: 'The hiring team marked this application as hired.',
  not_moving_forward: 'The hiring team is not moving forward with your application.',
};

/** What a hiring team may add in its own words when it declines. */
export const DECLINE_NOTE_LIMIT = 400;
/** Places to begin. Kind, true whoever it is for, and none of them says what was wrong. */
export const DECLINE_STARTS = [
  'Thank you for the time you put into this.',
  'We enjoyed reading your idea.',
  'We chose somebody else for this role.',
  'Please write to us again for another role.',
] as const;

/** What the candidate is told, before it is told. Back to "New" is the one quiet move. */
export const told = (stage: ApplicationStage): string =>
  stage === 'new' ? 'They are not told about this.' : `They will read: “${STAGE_NOTICE[stage]}”`;

/** The same beside the button that does it: "Shortlist: they will read …". */
export const toldBy = (label: string, stage: ApplicationStage): string =>
  `${label}: ${told(stage).replace(/^T/, 't')}`;

export { WORK_MODE_LABEL } from '@/lib/engagement';

/** Why nobody can apply to a new company yet, in the same words everywhere. No time is promised. */
export const IN_REVIEW = {
  title: 'Rolish is checking your company',
  text: 'Until then nobody can apply here and no pitches arrive. We email you when it is decided.',
  /** For a team with no role yet: the one thing worth doing meanwhile. */
  meanwhile: 'Post your first role now: people can apply to it once we approve your company.',
} as const;

export const emptyStageCounts = (): Record<ApplicationStage, number> =>
  Object.fromEntries(APPLICATION_STAGES.map((stage) => [stage, 0])) as Record<
    ApplicationStage,
    number
  >;

/** How long a stage move can be taken back. Only then is the candidate told of it. */
export const UNDO_SECONDS = 12;
/** Roles one hiring user may post in 24 hours. */
export const ROLE_POSTS_PER_DAY = 20;
/** Messages one person may send in application threads in 24 hours. */
export const THREAD_MESSAGES_PER_DAY = 60;
/** Colleagues a team may take off in 24 hours: enough to put a team right, not to empty it. */
export const TEAM_REMOVALS_PER_DAY = 5;
/** Notes one hiring user may write in 24 hours. */
export const NOTES_PER_DAY = 200;
/** Emails a candidate gets in 24 hours about stage moves of one application. The tracker shows every move. */
export const STAGE_NOTICES_PER_DAY = 3;
/** This many on one page, the newest first. A link leads to the older ones. */
export const NOTES_SHOWN = 100;
export const MESSAGES_SHOWN = 100;
/** The newest this many are shown. The screen says so when a list is that long. */
export const ROLE_APPLICATIONS_SHOWN = 500;
/** On one page of applicants. Those that need the company come first. */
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
