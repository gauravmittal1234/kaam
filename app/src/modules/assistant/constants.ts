/** Fixed values for Connect-your-AI. Plain values: safe to import from client components. */

/** What an app may be allowed to do. There is no permission to send: nothing here can. */
export const SCOPE_READ = 'rolish:read';
export const SCOPE_DRAFT = 'rolish:draft';
/** Asked for by apps that want to stay connected. Every connection stays until it is removed. */
export const SCOPE_OFFLINE = 'offline_access';

const MINUTE = 60_000;
export const CODE_TTL_MS = 2 * MINUTE;
export const ACCESS_TTL_MS = 30 * MINUTE;
export const REFRESH_TTL_MS = 30 * 24 * 60 * MINUTE;

export const MAX_CONNECTIONS = 20;
export const ACTIVITY_SHOWN = 30;

/** What the consent screen says an app can read. Each line matches a tool in ./tools. */
export const CAN_READ = [
  'Your profile and preferences, never your minimum or current pay',
  'Your matches scored without your pay, the job posts and the pay they state',
  'What it needs to write a pitch you left to your own AI: your profile, the job post and pages about the company',
  'Your pitches, tracker, follow-ups and conversations Rolish started',
  'The insider sessions you booked',
] as const;

export const CAN_DRAFT = [
  'Start a pitch, or write one you left to your own AI. It waits for your review',
  'Save a draft reply or follow-up, which waits for your approval',
  'Move a pitch to another stage on your tracker',
] as const;

/** What each tool is called on the activity list. */
export const TOOL_LABELS: Record<string, string> = {
  get_my_profile: 'Read your profile',
  list_matches: 'Read your matches',
  get_role: 'Read a job post',
  compare_posted_pay: 'Compared posted pay',
  list_pitches: 'Read your list of pitches',
  get_pitch: 'Read a pitch',
  get_tracker: 'Read your tracker',
  list_follow_ups: 'Read your follow-ups',
  list_conversations: 'Read your list of conversations',
  get_conversation: 'Read a conversation',
  list_insider_sessions: 'Read your insider sessions',
  get_writing_brief: 'Read what it needs to write a pitch',
  get_draft_problems: 'Read what to fix in a pitch',
  start_pitch: 'Started a pitch',
  save_pitch_draft: 'Handed in a pitch',
  fix_pitch_draft: 'Corrected a pitch',
  save_follow_up_draft: 'Saved a follow-up draft',
  save_reply_draft: 'Saved a reply draft',
  set_tracker_stage: 'Changed a tracker stage',
};

export type CallOutcome = 'started' | 'ok' | 'refused' | 'failed' | 'limited';

export interface ConnectionView {
  connectionId: number;
  name: string;
  /** Where its sign-in returns to: the site's host, or "an app on your computer". */
  returnsTo: string;
  canDraft: boolean;
  connectedAt: Date;
  lastUsedAt: Date | null;
}

export interface ActivityView {
  id: number;
  at: Date;
  appName: string;
  tool: string;
  outcome: CallOutcome;
  /** Where on Rolish the record is, when the call was about one record. */
  href: string | null;
}
