import {
  boolean,
  char,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  varchar,
} from 'drizzle-orm/pg-core';
import type { RecipientType } from '@/modules/pitch/schema';

/** Drizzle definitions for outreach. The SQL in `drizzle/` is the source of truth. */

const id = () => integer('id').primaryKey().generatedAlwaysAsIdentity({ startWith: 100 });
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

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
  'sent',
  'failed',
  'skipped',
  'cancelled',
] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

export type CancelReason = 'reply' | 'candidate' | 'stage';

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
  'page_turned_off',
  'page_turned_on',
] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export const pitchOutreach = pgTable('pitch_outreach', {
  id: id(),
  pitchId: integer('pitch_id').notNull(),
  userId: integer('user_id').notNull(),
  stage: varchar('stage', { length: 10 }).$type<OutreachStage>().notNull().default('sent'),
  stageChangedAt: ts('stage_changed_at').notNull().defaultNow(),
  pageToken: varchar('page_token', { length: 64 }).notNull(),
  isPageEnabled: boolean('is_page_enabled').notNull().default(true),
  pagePublishedAt: ts('page_published_at'),
  pageCandidateName: varchar('page_candidate_name', { length: 120 }).notNull(),
  pageRoleTitle: varchar('page_role_title', { length: 300 }).notNull(),
  pageCompanyName: varchar('page_company_name', { length: 200 }).notNull(),
  pageCaseStudyTitle: varchar('page_case_study_title', { length: 200 }),
  pageCaseStudyBody: text('page_case_study_body').notNull(),
  voiceIntroId: integer('voice_intro_id'),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const outreachMessages = pgTable('outreach_messages', {
  id: id(),
  pitchId: integer('pitch_id').notNull(),
  userId: integer('user_id').notNull(),
  kind: varchar('kind', { length: 10 }).$type<MessageKind>().notNull(),
  step: smallint('step'),
  status: varchar('status', { length: 14 }).$type<MessageStatus>().notNull(),
  dueAt: ts('due_at'),
  recipientType: varchar('recipient_type', { length: 16 }).$type<RecipientType>(),
  toName: varchar('to_name', { length: 120 }),
  toEmail: varchar('to_email', { length: 255 }).notNull(),
  ccEmail: varchar('cc_email', { length: 255 }),
  subject: varchar('subject', { length: 300 }),
  body: text('body'),
  /** Always read through `evidenceSchema`. */
  evidence: jsonb('evidence').$type<unknown>().notNull().default([]),
  isEdited: boolean('is_edited').notNull().default(false),
  draftFailure: varchar('draft_failure', { length: 300 }),
  approvedAt: ts('approved_at'),
  approvedHash: char('approved_hash', { length: 64 }),
  replyToReplyId: integer('reply_to_reply_id'),
  sentAt: ts('sent_at'),
  providerMessageId: varchar('provider_message_id', { length: 255 }),
  providerThreadId: varchar('provider_thread_id', { length: 255 }),
  rfcMessageId: varchar('rfc_message_id', { length: 300 }),
  bouncedAt: ts('bounced_at'),
  failure: varchar('failure', { length: 300 }),
  cancelReason: varchar('cancel_reason', { length: 10 }).$type<CancelReason>(),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const outreachReplies = pgTable('outreach_replies', {
  id: id(),
  pitchId: integer('pitch_id').notNull(),
  userId: integer('user_id').notNull(),
  messageId: integer('message_id').notNull(),
  providerMessageId: varchar('provider_message_id', { length: 255 }).notNull(),
  fromAddress: varchar('from_address', { length: 320 }).notNull(),
  fromName: varchar('from_name', { length: 200 }),
  receivedAt: ts('received_at').notNull(),
  body: text('body').notNull(),
  category: varchar('category', { length: 12 }).$type<ReplyCategory>().notNull(),
  categorySource: varchar('category_source', { length: 10 }).$type<CategorySource>().notNull(),
  seenAt: ts('seen_at'),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const outreachEvents = pgTable('outreach_events', {
  id: id(),
  pitchId: integer('pitch_id').notNull(),
  userId: integer('user_id').notNull(),
  kind: varchar('kind', { length: 24 }).$type<EventKind>().notNull(),
  detail: varchar('detail', { length: 300 }),
  messageId: integer('message_id'),
  occurredAt: ts('occurred_at').notNull().defaultNow(),
  createdAt: ts('created_at').notNull().defaultNow(),
});
