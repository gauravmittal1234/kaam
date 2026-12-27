import type { BadgeTone } from '@/components/ui';
import type { CancelReason, CategorySource, EventKind, MessageStatus } from './constants';
import type { TrackerStage } from './types';

/** Words for the outreach screens. Dates are shown in India time, whatever the server's zone. */

const day = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Asia/Kolkata',
});
const dayTime = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: 'Asia/Kolkata',
});

export const formatDay = (date: Date) => day.format(date);
export const formatDayTime = (date: Date) => dayTime.format(date);

export const STAGE_TONE: Record<TrackerStage, BadgeTone> = {
  drafted: 'neutral',
  approved: 'amber',
  sent: 'indigo',
  replied: 'green',
  interview: 'green',
  offer: 'green',
  closed: 'neutral',
  not_a_fit: 'neutral',
  withdrawn: 'neutral',
};

export const EVENT_LABEL: Record<EventKind, string> = {
  send_requested: 'Send requested',
  sent: 'Pitch sent',
  send_failed: 'A send did not go through',
  follow_up_planned: 'Follow-up planned',
  follow_up_drafted: 'Follow-up drafted for your approval',
  follow_up_approved: 'Follow-up approved by you',
  follow_up_sent: 'Follow-up sent',
  follow_up_skipped: 'Follow-up skipped',
  follow_ups_cancelled: 'Follow-ups cancelled',
  follow_ups_restored: 'Follow-ups planned again',
  reply_received: 'Reply received',
  auto_reply_received: 'Automatic reply received',
  bounced: 'Message bounced',
  reply_sent: 'You replied',
  link_viewed: 'Pitch page viewed',
  opened_linkedin: 'You opened LinkedIn',
  opened_whatsapp: 'You opened WhatsApp',
  stage_changed: 'Stage set by you',
  stage_followed: 'Stage moved by an interview or offer',
  page_turned_off: 'Pitch page turned off',
  page_turned_on: 'Pitch page turned on',
  self_sent: 'You sent it yourself',
  self_sent_undone: 'You took back that you sent it',
};

export const MESSAGE_STATUS_LABEL: Record<MessageStatus, string> = {
  planned: 'Planned',
  drafting: 'Being drafted',
  needs_approval: 'Needs your approval',
  approved: 'Approved, not sent',
  queued: 'Sending',
  sending: 'Sending',
  sent: 'Sent',
  failed: 'Not sent',
  skipped: 'Skipped',
  cancelled: 'Cancelled',
};

export const MESSAGE_STATUS_TONE: Record<MessageStatus, BadgeTone> = {
  planned: 'neutral',
  drafting: 'indigo',
  needs_approval: 'amber',
  approved: 'green',
  queued: 'indigo',
  sending: 'indigo',
  sent: 'green',
  failed: 'red',
  skipped: 'neutral',
  cancelled: 'neutral',
};

export const CANCEL_REASON_TEXT: Record<CancelReason, string> = {
  reply: 'Cancelled because a reply arrived.',
  candidate: 'Cancelled by you.',
  stage: 'Cancelled because the stage changed.',
  hold: 'Cancelled because the company is on hold while Rolish checks its details.',
};

export const CATEGORY_SOURCE_TEXT: Record<CategorySource, string> = {
  rule: 'Sorted automatically from how the message was marked.',
  ai: 'Sorted by AI. Change it if it is wrong.',
  candidate: 'Set by you.',
  none: 'Not sorted. Choose what fits.',
};

export const plural = (count: number, one: string, many = `${one}s`) =>
  `${count.toLocaleString('en-IN')} ${count === 1 ? one : many}`;
