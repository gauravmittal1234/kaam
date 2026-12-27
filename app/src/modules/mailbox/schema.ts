import { char, integer, pgTable, timestamp, varchar } from 'drizzle-orm/pg-core';

/** Drizzle definitions for connected mailboxes. The SQL in `drizzle/` is the source of truth. */

const id = () => integer('id').primaryKey().generatedAlwaysAsIdentity({ startWith: 100 });
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export type MailboxStatus = 'connected' | 'needs_reconnect' | 'disconnected';

export const mailboxes = pgTable('mailboxes', {
  id: id(),
  userId: integer('user_id').notNull(),
  address: varchar('address', { length: 320 }).notNull(),
  status: varchar('status', { length: 16 }).$type<MailboxStatus>().notNull(),
  refreshTokenSealed: varchar('refresh_token_sealed', { length: 2000 }),
  accessTokenSealed: varchar('access_token_sealed', { length: 6000 }),
  accessTokenExpiresAt: ts('access_token_expires_at'),
  connectedAt: ts('connected_at').notNull(),
  disconnectedAt: ts('disconnected_at'),
  /** When the candidate was emailed that Google ended it. Cleared on connecting again. */
  reconnectToldAt: ts('reconnect_told_at'),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const mailboxConnectAttempts = pgTable('mailbox_connect_attempts', {
  id: id(),
  userId: integer('user_id').notNull(),
  sessionId: integer('session_id').notNull(),
  stateHash: char('state_hash', { length: 64 }).notNull(),
  codeChallenge: char('code_challenge', { length: 43 }).notNull(),
  returnTo: varchar('return_to', { length: 200 }).notNull(),
  expiresAt: ts('expires_at').notNull(),
  usedAt: ts('used_at'),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});
