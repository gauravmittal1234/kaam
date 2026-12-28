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

import type {
  CancelReason,
  CategorySource,
  EventKind,
  MessageKind,
  MessageStatus,
  OutreachStage,
  ReplyCategory,
} from './constants';

export * from './constants';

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
  /** The sender was told, before Send, that the page shows where its facts were read. */
  areSourcesShown: boolean('are_sources_shown').notNull().default(false),
  voiceIntroId: integer('voice_intro_id'),
  /** When a look for replies was last queued. Null: never. */
  lastCheckedAt: ts('last_checked_at'),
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
  /** Failed tries at drafting this follow-up. After a few the system stops trying by itself. */
  draftTries: smallint('draft_tries').notNull().default(0),
  /** When the candidate pressed Send. */
  queuedAt: ts('queued_at'),
  /** The key the mailbox is given; it holds a fingerprint of the exact mail. */
  sendKey: varchar('send_key', { length: 120 }),
  sendHash: char('send_hash', { length: 64 }),
  sendStartedAt: ts('send_started_at'),
  /** When the mailbox answered that it has the message. */
  handedAt: ts('handed_at'),
  sentAt: ts('sent_at'),
  providerMessageId: varchar('provider_message_id', { length: 255 }),
  providerThreadId: varchar('provider_thread_id', { length: 255 }),
  rfcMessageId: varchar('rfc_message_id', { length: 300 }),
  /** The mailbox this goes from. Null with an adapter that has no mailboxes. */
  mailboxId: integer('mailbox_id'),
  /** The candidate said it had gone; the mailbox could not confirm it, so there are no ids. */
  settledAt: ts('settled_at'),
  /** Part of the send key: goes up when the candidate says a send never arrived. */
  sendRound: smallint('send_round').notNull().default(0),
  bouncedAt: ts('bounced_at'),
  /** The email that came back undelivered, whose words this one takes over. */
  replacesMessageId: integer('replaces_message_id'),
  /** The case study and the resume go with it, as they did with that one. */
  carriesFiles: boolean('carries_files').notNull().default(false),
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
  /** The candidate said it needs no answer. */
  answerDismissedAt: ts('answer_dismissed_at'),
  /** Set when its mailbox was disconnected: text, name and address are gone. */
  bodyDeletedAt: ts('body_deleted_at'),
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
