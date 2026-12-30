import { z } from 'zod';
import type { BrokenRule } from '@/modules/email-rules/rules';
import type { ToldStage } from '@/modules/hiring/candidate';
import type { RecipientType, Writer } from '@/modules/pitch/schema';
import type { Applied, SelfSent } from '@/modules/pitch/types';
import {
  OUTREACH_STAGES,
  type CancelReason,
  type ManualStage,
  type CategorySource,
  type EventKind,
  type MessageKind,
  type MessageStatus,
  type ReplyCategory,
} from './constants';

/** Shapes, limits and words for outreach. Safe to import from client components. */

/**
 * The most messages one candidate may send through Rolish in 24 hours: first emails,
 * follow-ups and replies together. Gmail itself allows 500 a day; a job search needs far
 * fewer, and a low number keeps a candidate's mailbox from looking like a bulk sender.
 */
export const OUTREACH_SENDS_PER_DAY = 20;
/** AI drafts (replies, and follow-ups drafted on request) one candidate may ask for in 24 hours. */
export const OUTREACH_AI_DRAFTS_PER_DAY = 30;
/** Views of a pitch page closer together than this count once. */
export const PAGE_VIEW_GAP_SECONDS = 60;
/** A reply longer than this is cut when stored. */
export const MAX_REPLY_CHARS = 20_000;
/** How much of a reply is given to the AI. */
export const MAX_REPLY_CHARS_FOR_AI = 6000;
export const MESSAGE_BODY_LIMIT = 4000;
/** After a draft fails, the system tries again after this long. */
export const DRAFT_RETRY_HOURS = 24;
/** Failed tries at drafting a follow-up before the system leaves it to the candidate. */
export const DRAFT_MAX_TRIES = 3;
/** A sent pitch is checked for replies for this long. */
export const REPLY_WATCH_DAYS = 90;
/** How many times a send is tried before it is given up on. */
export const SEND_ATTEMPTS = 3;
/** A message waiting to be sent, or part-way through, this long with no job gets a new one. */
export const STUCK_AFTER_MINUTES = 10;
/** A message still waiting to be sent after this long is given up on: nothing has gone. */
export const SEND_QUEUE_MAX_HOURS = 24;

export const TRACKER_STAGES = ['drafted', 'approved', ...OUTREACH_STAGES] as const;
export type TrackerStage = (typeof TRACKER_STAGES)[number];

/** The main line of the funnel, in order. The last two stages of the list sit beside it. */
export const FUNNEL_LINE: TrackerStage[] = [
  'drafted',
  'approved',
  'sent',
  'replied',
  'interview',
  'offer',
  'closed',
];

export const STAGE_LABEL: Record<TrackerStage, string> = {
  drafted: 'Needs your review',
  approved: 'Approved',
  sent: 'Sent',
  replied: 'Heard back',
  interview: 'Interview',
  offer: 'Offer',
  closed: 'Closed',
  not_a_fit: 'Not a fit',
  withdrawn: 'Withdrawn',
};

/** In the history: they were called or written to where Rolish cannot see it, and said so. */
export const HEARD_ELSEWHERE = 'Heard back, away from Rolish';

/** A stage as it was written in the history. The second stage had another word before. */
export const stageNamed = (label: string | null): TrackerStage | undefined =>
  label === 'Replied' || label === HEARD_ELSEWHERE
    ? 'replied'
    : TRACKER_STAGES.find((stage) => STAGE_LABEL[stage] === label);

/** What a hiring team on Rolish has done with an application, as its candidate was told. */
export interface TeamSide {
  applicationId: number;
  stage: ToldStage | null;
  /** How far that is in the tracker's own stages. The candidate cannot set it back from there. */
  reached: TrackerStage | null;
  shortlistedAt: Date | null;
  /** They have written to the candidate on Rolish. */
  hasWritten: boolean;
}

/** One application as far as its status goes. */
export interface Standing {
  stage: TrackerStage;
  replyCount: number;
  /** Null: no hiring team on Rolish has it. */
  team?: TeamSide | null;
}

/**
 * What each stage is called for one application: the tracker's word, or the hiring team's
 * own where they set it. Every screen that names a stage of an application asks here.
 */
export function stageNames({ replyCount, team }: Standing): Record<TrackerStage, string> {
  // Someone who was answered first and shortlisted later is "Shortlisted" while they are.
  const isShortlist =
    team?.stage === 'shortlisted' ||
    (Boolean(team?.shortlistedAt) && replyCount === 0 && !team?.hasWritten);
  return {
    ...STAGE_LABEL,
    ...(isShortlist ? { replied: 'Shortlisted' } : {}),
    ...(team?.stage === 'hired' ? { offer: 'Hired' } : {}),
    ...(team?.stage === 'not_moving_forward' ? { not_a_fit: 'Not moving forward' } : {}),
  };
}

export const stageName = (standing: Standing): string => stageNames(standing)[standing.stage];

export const REPLY_CATEGORY_LABEL: Record<ReplyCategory, string> = {
  interested: 'Interested',
  wants_call: 'Wants a call',
  not_now: 'Not now',
  rejected: 'Rejected',
  auto_reply: 'Auto-reply or out of office',
  bounce: 'Bounce: the address did not work',
  other: 'Other',
};

/** An auto-reply or a bounce is not a reply from a person. */
export const isRealReply = (category: ReplyCategory) =>
  category !== 'auto_reply' && category !== 'bounce';

/** A follow-up or reply draft that is still waiting on the candidate or the system. */
export const PENDING_STATUSES: MessageStatus[] = [
  'planned',
  'drafting',
  'needs_approval',
  'approved',
  'failed',
];

/** Where Gmail is connected and reconnected. */
export const RECONNECT_PATH = '/preferences#mailbox';

/** One claim in an AI draft and the quote that backs it. */
export const evidenceSchema = z
  .array(
    z.object({
      sentence: z.string(),
      claim: z.string(),
      quote: z.string(),
      sourceLabel: z.string(),
      sourceUrl: z.string().nullable(),
    }),
  )
  .catch([]);
export type EvidenceItem = z.infer<typeof evidenceSchema>[number];

export type MailState = 'ready' | 'not_connected' | 'needs_reconnect' | 'off';
export interface MailStatus {
  state: MailState;
  /** The connected Gmail address. Null when there is none, or mail does not go by Gmail. */
  address: string | null;
}

/** A send whose answer was lost, long enough ago that the system's own checks have had their turn. */
export const isInDoubt = (
  message: {
    status: MessageStatus;
    handedAt: Date | null;
    failure: string | null;
    sendStartedAt: Date | null;
  },
  now: Date,
): boolean =>
  message.status === 'sending' &&
  message.handedAt === null &&
  message.failure !== null &&
  message.sendStartedAt !== null &&
  now.getTime() - message.sendStartedAt.getTime() >= STUCK_AFTER_MINUTES * 60_000;

export interface MessageView {
  id: number;
  kind: MessageKind;
  step: number | null;
  status: MessageStatus;
  dueAt: Date | null;
  recipientType: RecipientType | null;
  toName: string | null;
  toEmail: string;
  ccEmail: string | null;
  subject: string | null;
  body: string | null;
  /** Of who it goes to, its subject and its text, as shown. Approving sends it back. */
  fingerprint: string;
  evidence: EvidenceItem[];
  /** The candidate's own standing rules this breaks, while it can still be changed. */
  brokenRules: BrokenRule[];
  isEdited: boolean;
  /** Set when it is the email that did not reach somebody else, made ready for this person. */
  replaces?: {
    name: string;
    /** That person's name, when it is still in the text. */
    staleName: string | null;
    carriesFiles: boolean;
  };
  /** Set when it goes to the person who had the first email, in the same thread. */
  again?: { subject: string };
  draftFailure: string | null;
  approvedAt: Date | null;
  sentAt: Date | null;
  hasBounced: boolean;
  failure: string | null;
  /** It could not be confirmed that this went: the candidate can settle it. */
  isInDoubt: boolean;
  /** Recorded as sent on the candidate's word: replies to it cannot be seen. */
  isSettled: boolean;
  cancelReason: CancelReason | null;
  attachments: string[];
}

export interface ReplyView {
  id: number;
  fromAddress: string;
  fromName: string | null;
  receivedAt: Date;
  /** Untrusted text from outside. Render as text only. */
  body: string;
  /** The earlier email their mail program put under it. Untrusted as well. */
  quoted: string | null;
  category: ReplyCategory;
  categorySource: CategorySource;
  isUnread: boolean;
  /** Its mailbox was disconnected: the text and the sender are gone, `body` says so. */
  isDeleted: boolean;
}

export interface TimelineEvent {
  id: number;
  kind: EventKind;
  detail: string | null;
  occurredAt: Date;
}

export interface TrackerItem {
  pitchId: number;
  roleId: number;
  roleTitle: string;
  /** The company has posted no job: `roleTitle` is the work they would do. */
  isDirect: boolean;
  companyId: number;
  companyName: string;
  stage: TrackerStage;
  /** The latest thing that happened, for the list. */
  lastAt: Date;
  sentAt: Date | null;
  /** When the candidate applied with it through Rolish: no email went out. */
  appliedAt: Date | null;
  /** The hiring team on Rolish that has it. */
  team?: TeamSide | null;
  /** They sent it themself, away from Rolish. */
  selfSent: SelfSent | null;
  /** They applied on another site. */
  applied: Applied | null;
  /** False: an application on another site for which nothing was written here. */
  hasPitch: boolean;
  replyCount: number;
  viewCount: number;
  /** Follow-ups not yet sent, skipped or cancelled. */
  openFollowUps: number;
  draftsToApprove: number;
  /** One of them is an email that came back, made ready for the next person. */
  hasNextPerson: boolean;
  /** When the next follow-up is due to be drafted. Null: none is planned. */
  nextFollowUpAt: Date | null;
}

/** Over, whoever ended it. */
export const isEnded = (stage: TrackerStage): boolean =>
  stage === 'closed' || stage === 'not_a_fit' || stage === 'withdrawn';

/**
 * How far an application has got. An interview or an offer that is there says so, also where
 * the pitch itself was not moved along. The list, the board and its own page all ask here.
 */
export function reachedStage(
  stage: TrackerStage,
  has: { interviews: { status: string }[]; offers: { status: string }[] },
): TrackerStage {
  if (isEnded(stage) || stage === 'offer') return stage;
  if (has.offers.some(({ status }) => status === 'open' || status === 'accepted')) return 'offer';
  return has.interviews.some(({ status }) => status !== 'cancelled') ? 'interview' : stage;
}

export type Funnel = Record<TrackerStage, number>;

export interface TrackerList {
  items: TrackerItem[];
  /** Counts over all of the candidate's pitches, whatever the filters. */
  funnel: Funnel;
  total: number;
  companies: { id: number; name: string }[];
  filters: { stage: TrackerStage | null; companyId: number | null };
}

export interface PageState {
  url: string;
  isEnabled: boolean;
  viewCount: number;
  lastViewedAt: Date | null;
  /** It shows where its facts about the company were read. */
  areSourcesShown: boolean;
}

export interface TrackerPitch {
  /** An email of this pitch counts as sent but is not found in the mailbox: no reply to it can be seen. */
  areRepliesUnseen: boolean;
  pitchId: number;
  roleId: number;
  roleTitle: string;
  /** The company has posted no job: `roleTitle` is the work they would do. */
  isDirect: boolean;
  /** Who writes follow-ups that come due. Left out: Rolish. */
  writer?: Writer;
  companyId: number;
  companyName: string;
  stage: TrackerStage;
  /** They set the stage by hand and can take it back, to this one. */
  backTo?: 'sent' | 'replied' | null;
  sentAt: Date | null;
  /** When the candidate applied with it through Rolish: no email went out. */
  appliedAt: Date | null;
  /** The hiring team on Rolish that has it. */
  team?: TeamSide | null;
  /** They sent it themself, away from Rolish: no follow-ups, no page, no replies seen. */
  selfSent: SelfSent | null;
  /** They applied on another site. */
  applied: Applied | null;
  /** False: an application on another site for which nothing was written here. */
  hasPitch: boolean;
  timeline: TimelineEvent[];
  first: MessageView | null;
  followUps: MessageView[];
  replyCount: number;
  /** The company wrote last, and the candidate has neither answered nor said it needs none. */
  needsAnswer: boolean;
  /** Who wrote last, once somebody has replied. */
  lastWriter: 'them' | 'you' | null;
  page: PageState | null;
  /** The short text for LinkedIn or WhatsApp. Null until the pitch is sent. */
  channelText: string | null;
}

/** `outside`: the candidate said so. `team`: the hiring team did it on Rolish. */
export type HeardBy = 'outside' | 'team' | null;
export const HEARD_TEXT = {
  outside: 'Heard back outside Rolish',
  team: 'The hiring team answered on Rolish',
} as const;

export interface ConversationSummary {
  pitchId: number;
  roleTitle: string;
  companyId: number;
  companyName: string;
  stage: TrackerStage;
  /** The stage in words, as every other screen has it. */
  stageName?: string;
  lastAt: Date;
  /** They were answered, and not by a reply Rolish has read. */
  heard: HeardBy;
  /** The newest reply from a person, cut short. Untrusted text: render as text only. */
  lastReplyPreview: string | null;
  /** What the candidate answered after it, cut short. Null: the last word is not theirs. */
  ownLastPreview: string | null;
  unreadCount: number;
  replyCount: number;
  /** The company wrote last, and the candidate has neither answered nor said it needs none. */
  needsAnswer: boolean;
}

export type ConversationEntry =
  { type: 'sent'; at: Date; message: MessageView } | { type: 'reply'; at: Date; reply: ReplyView };

export interface Conversation {
  pitchId: number;
  roleTitle: string;
  companyId: number;
  companyName: string;
  stage: TrackerStage;
  /** The stage in words, as every other screen has it. */
  stageName?: string;
  /** They were answered, and not by a reply Rolish has read. */
  heard: HeardBy;
  entries: ConversationEntry[];
  /** The reply the candidate is writing, if any. */
  draft: MessageView | null;
  /** The company wrote last, and the candidate has neither answered nor said it needs none. */
  needsAnswer: boolean;
  /** Who a new reply would go to: the latest person who wrote back. Null: nobody has. */
  replyTo: { replyId: number; address: string; name: string | null } | null;
}

export interface Attention {
  unreadReplies: number;
  draftsToApprove: number;
}

export interface PublicPitchPage {
  candidateName: string;
  roleTitle: string;
  /** It answers no posting, so it is not "for the … role". */
  isDirect: boolean;
  companyName: string;
  caseStudyTitle: string | null;
  caseStudyBody: string;
  hasVoiceIntro: boolean;
}

export type { ManualStage };

/**
 * Shown in place of a reply that arrived with no text Rolish could read (formatted text
 * only, or only an attachment). Never stored as the reply: it is our sentence, not theirs.
 */
export const UNREADABLE_REPLY =
  'This reply has no plain text that Rolish could read. Open it in your mailbox to see it.';
/** Shown in place of a reply whose mailbox has been disconnected. */
export const DELETED_REPLY =
  'The text of this reply was deleted when you disconnected your Gmail. Rolish did not touch the email itself.';

/** Why a message was not sent. Out of date as soon as the mailbox is connected again. */
export const CONNECTION_ENDED =
  'Google has ended the connection to your Gmail, so nothing can be sent. Reconnect it and press Send again.';
