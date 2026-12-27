/** The fixed lists outreach uses. Plain values: safe to import from client components. */

/** Where a sent pitch stands. `sent` and `replied` are set by the system. */
export const OUTREACH_STAGES = [
  'sent',
  'replied',
  'interview',
  'offer',
  'closed',
  'not_a_fit',
  'withdrawn',
] as const;
export type OutreachStage = (typeof OUTREACH_STAGES)[number];

export const MESSAGE_KINDS = ['first', 'follow_up', 'reply'] as const;
export type MessageKind = (typeof MESSAGE_KINDS)[number];

export const MESSAGE_STATUSES = [
  'planned',
  'drafting',
  'needs_approval',
  'approved',
  'queued',
  // Committed to and with the mailbox; the result is not recorded in full yet.
  'sending',
  'sent',
  'failed',
  'skipped',
  'cancelled',
] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

export type CancelReason = 'reply' | 'candidate' | 'stage' | 'hold';

export const REPLY_CATEGORIES = [
  'interested',
  'wants_call',
  'not_now',
  'rejected',
  'auto_reply',
  'bounce',
  'other',
] as const;
export type ReplyCategory = (typeof REPLY_CATEGORIES)[number];
export type CategorySource = 'rule' | 'ai' | 'candidate' | 'none';

export const EVENT_KINDS = [
  'send_requested',
  'sent',
  'send_failed',
  'follow_up_planned',
  'follow_up_drafted',
  'follow_up_approved',
  'follow_up_sent',
  'follow_up_skipped',
  'follow_ups_cancelled',
  'follow_ups_restored',
  'reply_received',
  'auto_reply_received',
  'bounced',
  'reply_sent',
  'link_viewed',
  'opened_linkedin',
  'opened_whatsapp',
  'stage_changed',
  // An interview or an offer moved it, not the candidate by hand.
  'stage_followed',
  'page_turned_off',
  'page_turned_on',
  // The candidate sent it themself, away from Rolish; or took that back.
  'self_sent',
  'self_sent_undone',
] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

/** Stages the candidate sets by hand. Everything before them is worked out from what happened. */
export const MANUAL_STAGES = ['interview', 'offer', 'closed', 'not_a_fit', 'withdrawn'] as const;
export type ManualStage = (typeof MANUAL_STAGES)[number];
