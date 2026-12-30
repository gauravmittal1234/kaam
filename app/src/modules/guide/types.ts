import type { AccountKind } from '@/lib/db/schema';

/** Shapes and limits of the guide. Safe to import from client components. */

/** What a person chose about the guide itself. Never what they have done: that is a fact. */
export const PATH_HIDDEN = 'path:hidden';
export const PATH_FINISHED = 'path:finished';
export const TEAM_SKIPPED = 'skip:team';
/** They asked for the tips again: they show whoever they are and whatever they have used. */
export const TIPS_AGAIN = 'tips:again';
export const tipMark = (id: string) => `tip:${id}`;

/** Tips are for people who joined less than this many days ago. */
export const NEW_FOR_DAYS = 30;
/** With this many applications sent, or applicants answered, nobody needs to be shown the way. */
export const KNOWS_THE_WAY = 5;

/** Read from the records of other modules each time. */
export interface CandidateFacts {
  kind: 'candidate';
  /** A resume is in, and not confirmed yet. */
  hasStarted: boolean;
  hasProfile: boolean;
  hasPreferences: boolean;
  hasPitch: boolean;
  sent: number;
  /** A look or a part was chosen and saved, or the web resume is up. */
  hasResume: boolean;
  hasGoal: boolean;
}
export interface HiringFacts {
  kind: 'hiring';
  isVerified: boolean;
  /** Rolish has looked at the company: applications can arrive. */
  isReviewed: boolean;
  /** Somebody of the team posted one here. */
  hasRole: boolean;
  /** Open roles read from the company's own job board: listed, and posted by nobody here. */
  foundRoles: number;
  applicants: number;
  /** Applicants moved to a stage, or a conversation begun. */
  answered: number;
  teammates: number;
}
export type Facts = CandidateFacts | HiringFacts;

/**
 * Setting up is the first two steps of the path on Home, and is counted as those, so that one
 * number means one thing from the first screen on. guide-rules.test.ts holds it to the path.
 */
export const CANDIDATE_STEPS = 6;
export const SET_UP_STEP = {
  resume: { at: 1, name: 'Your resume' },
  wants: { at: 2, name: 'Preferences' },
} as const;

export type StepState =
  | 'done'
  /** They said it is not for them. */
  | 'skipped'
  /** Can be done now. */
  | 'ready'
  /** It is somebody else's turn. */
  | 'waiting'
  /** Another step comes first. */
  | 'locked';

export interface PathStep {
  id: string;
  label: string;
  state: StepState;
}
export interface GuidePath {
  kind: AccountKind;
  steps: PathStep[];
  /** The one to open first. Null once nothing is left. */
  openId: string | null;
  /** Done, and nothing else: a skipped step is not counted as done. */
  done: number;
}

/** A tip as the browser needs it. */
export interface TipView {
  id: string;
  /** The page it belongs to: `:id` stands for a number. */
  path: string;
  /** What has to be in the address after "?". */
  query?: { name: string; value: string };
  /** The control it stands beside, as a CSS selector. The first one that can be seen. */
  anchor: string;
  /** What counts as using it, when that is more than pressing the control. */
  use?: string;
  title: string;
  text: string;
  /** The same in one line of a phone, up to 36 letters. */
  short: string;
}
