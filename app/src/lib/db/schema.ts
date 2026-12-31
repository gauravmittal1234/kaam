import { sql } from 'drizzle-orm';
import type { JobBoard } from '@/lib/job-boards';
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

/**
 * Drizzle table definitions for the foundation tables.
 * The SQL in `drizzle/` is the source of truth; these mirror it for typed queries.
 * Later phases add `src/modules/<name>/schema.ts` and re-export it from here.
 */

const id = () => integer('id').primaryKey().generatedAlwaysAsIdentity({ startWith: 100 });
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const createdAt = () => ts('created_at').notNull().defaultNow();
const updatedAt = () => ts('updated_at').notNull().defaultNow();

export const ACCOUNT_KINDS = ['candidate', 'hiring'] as const;
export type AccountKind = (typeof ACCOUNT_KINDS)[number];

export const JOB_STATUSES = ['queued', 'running', 'done', 'dead'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const HOLD_REASONS = ['identity', 'misuse', 'reports', 'other'] as const;
/**
 * `review_withdrawn`: set once, for reviews taken back before there were holds.
 * `declined`: staff said no to a company that waited for review.
 */
export type HoldReason = (typeof HOLD_REASONS)[number] | 'review_withdrawn' | 'declined';

export const companies = pgTable('companies', {
  id: id(),
  name: varchar('name', { length: 200 }).notNull(),
  emailDomain: varchar('email_domain', { length: 255 }),
  // Public facts. NULL means not known; each known fact has a row in company_fact_sources.
  websiteDomain: varchar('website_domain', { length: 255 }),
  industry: varchar('industry', { length: 60 }),
  fundingStage: varchar('funding_stage', { length: 30 }),
  sizeBand: varchar('size_band', { length: 20 }),
  hqLocation: varchar('hq_location', { length: 120 }),
  hasIndiaPresence: boolean('has_india_presence'),
  // In the words of its own hiring team, and shown as such.
  about: varchar('about', { length: 300 }),
  boardProvider: varchar('board_provider', { length: 20 }).$type<JobBoard>(),
  boardToken: varchar('board_token', { length: 100 }),
  // Set by an admin. NULL: not reviewed, so never shown to candidates as verified.
  reviewedAt: ts('reviewed_at'),
  createdByUserId: integer('created_by_user_id'),
  // Named by one candidate for themselves: nobody else ever sees it, and it is never reviewed.
  isPrivate: boolean('is_private').notNull().default(false),
  // A hold overrides everything above it. All three are set, or none is. See `@/modules/companies`.
  heldAt: ts('held_at'),
  holdReason: varchar('hold_reason', { length: 20 }).$type<HoldReason>(),
  heldBy: varchar('held_by', { length: 60 }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: ts('deleted_at'),
});

export const users = pgTable('users', {
  id: id(),
  email: varchar('email', { length: 320 }).notNull().unique('users_email_unique'),
  displayName: varchar('display_name', { length: 120 }),
  kind: varchar('kind', { length: 20 }).$type<AccountKind>().notNull(),
  companyId: integer('company_id').references(() => companies.id),
  isWorkEmailVerified: boolean('is_work_email_verified').notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: ts('deleted_at'),
});

export const loginCodes = pgTable('login_codes', {
  id: id(),
  email: varchar('email', { length: 320 }).notNull(),
  codeHash: char('code_hash', { length: 64 }).notNull(),
  accountKind: varchar('account_kind', { length: 20 }).$type<AccountKind>().notNull(),
  purpose: varchar('purpose', { length: 20 })
    .$type<'sign_in' | 'delete_account' | 'change_email'>()
    .notNull()
    .default('sign_in'),
  ipHash: char('ip_hash', { length: 64 }),
  requestTokenHash: char('request_token_hash', { length: 64 }),
  userId: integer('user_id').references(() => users.id),
  isKnownDevice: boolean('is_known_device').notNull().default(false),
  attemptCount: smallint('attempt_count').notNull().default(0),
  expiresAt: ts('expires_at').notNull(),
  consumedAt: ts('consumed_at'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Changes of a sign-in email that the address before can take back. See lib/auth/way-back.ts. */
export const emailChanges = pgTable('email_changes', {
  id: id(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id),
  fromEmail: varchar('from_email', { length: 320 }).notNull(),
  tokenHash: char('token_hash', { length: 64 }).notNull().unique('email_changes_token_hash_unique'),
  expiresAt: ts('expires_at').notNull(),
  usedAt: ts('used_at'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const sessions = pgTable('sessions', {
  id: id(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id),
  tokenHash: char('token_hash', { length: 64 }).notNull().unique('sessions_token_hash_unique'),
  expiresAt: ts('expires_at').notNull(),
  revokedAt: ts('revoked_at'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const jobs = pgTable('jobs', {
  id: id(),
  kind: varchar('kind', { length: 100 }).notNull(),
  payload: jsonb('payload')
    .$type<Record<string, unknown>>()
    .notNull()
    .default(sql`'{}'::jsonb`),
  status: varchar('status', { length: 20 }).$type<JobStatus>().notNull().default('queued'),
  attemptCount: smallint('attempt_count').notNull().default(0),
  maxAttempts: smallint('max_attempts').notNull().default(5),
  runAt: ts('run_at').notNull().defaultNow(),
  lockedAt: ts('locked_at'),
  lockedBy: varchar('locked_by', { length: 100 }),
  lastError: varchar('last_error', { length: 2000 }),
  finishedAt: ts('finished_at'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const auditLogs = pgTable('audit_logs', {
  id: id(),
  actorUserId: integer('actor_user_id').references(() => users.id),
  action: varchar('action', { length: 100 }).notNull(),
  subjectType: varchar('subject_type', { length: 60 }),
  subjectId: integer('subject_id'),
  detail: jsonb('detail')
    .$type<Record<string, unknown>>()
    .notNull()
    .default(sql`'{}'::jsonb`),
  createdAt: createdAt(),
});

export const devMail = pgTable('dev_mail', {
  id: id(),
  channel: varchar('channel', { length: 20 })
    .$type<'email' | 'whatsapp'>()
    .notNull()
    .default('email'),
  toAddress: varchar('to_address', { length: 320 }).notNull(),
  subject: varchar('subject', { length: 300 }).notNull(),
  body: text('body').notNull(),
  createdAt: createdAt(),
});

/** The development mailbox for candidate mail. Only its adapter reads or writes it. */
export const devMailboxMessages = pgTable('dev_mailbox_messages', {
  id: id(),
  accountUserId: integer('account_user_id').notNull(),
  direction: varchar('direction', { length: 3 }).$type<'out' | 'in'>().notNull(),
  idempotencyKey: varchar('idempotency_key', { length: 200 }),
  messageId: varchar('message_id', { length: 64 }).notNull(),
  threadId: varchar('thread_id', { length: 64 }).notNull(),
  rfcMessageId: varchar('rfc_message_id', { length: 300 }),
  inReplyTo: varchar('in_reply_to', { length: 300 }),
  fromAddress: varchar('from_address', { length: 320 }).notNull(),
  fromName: varchar('from_name', { length: 200 }),
  toAddresses: varchar('to_addresses', { length: 2000 }).notNull(),
  ccAddresses: varchar('cc_addresses', { length: 2000 }).notNull().default(''),
  subject: varchar('subject', { length: 300 }).notNull(),
  body: text('body').notNull(),
  attachments: jsonb('attachments').$type<unknown>().notNull().default([]),
  isAutoSubmitted: boolean('is_auto_submitted').notNull().default(false),
  isBounce: boolean('is_bounce').notNull().default(false),
  createdAt: createdAt(),
});

/**
 * Sends the Gmail adapter has started. A row is committed before Gmail is called, so a
 * later try can tell "never started" from "started, answer not known". Only that adapter
 * reads or writes it.
 */
export const mailSendAttempts = pgTable('mail_send_attempts', {
  id: id(),
  userId: integer('user_id').notNull(),
  idempotencyKey: varchar('idempotency_key', { length: 200 }).notNull(),
  finishedAt: ts('finished_at'),
  providerMessageId: varchar('provider_message_id', { length: 255 }),
  providerThreadId: varchar('provider_thread_id', { length: 255 }),
  rfcMessageId: varchar('rfc_message_id', { length: 300 }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: ts('deleted_at'),
});

export type User = typeof users.$inferSelect;
export type Company = typeof companies.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type LoginCode = typeof loginCodes.$inferSelect;
export type Job = typeof jobs.$inferSelect;
export type AuditLog = typeof auditLogs.$inferSelect;
export type DevMail = typeof devMail.$inferSelect;

// Module tables. The table holding candidates' private figures is deliberately
// absent: only one file inside the profile module may touch it.
export * from '@/modules/profile/schema';
export * from '@/modules/companies/schema';
export * from '@/modules/roles/schema';
export * from '@/modules/matching/schema';
export * from '@/modules/research/schema';
export * from '@/modules/pitch/schema';
export * from '@/modules/outreach/schema';
export * from '@/modules/hiring/schema';
export * from '@/modules/people/schema';
export * from '@/modules/funnel/schema';
export * from '@/modules/mailbox/schema';
export * from '@/modules/interviews/schema';
export * from '@/modules/prep/schema';
export * from '@/modules/ai-spend/schema';
export * from '@/modules/offers/schema';
export * from '@/modules/finder-credits/schema';
