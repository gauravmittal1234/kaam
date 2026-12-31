import { boolean, integer, jsonb, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import type { MessageSide } from '@/modules/hiring/types';
import type { InviteStatus, PersonCard, ReportReason } from './types';

/** Drizzle definitions for being found and being invited. The SQL in `drizzle/` is the truth. */

const id = () => integer('id').primaryKey().generatedAlwaysAsIdentity({ startWith: 100 });
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const createdAt = () => ts('created_at').notNull().defaultNow();
const updatedAt = () => ts('updated_at').notNull().defaultNow();

export const candidateFinding = pgTable('candidate_finding', {
  id: id(),
  userId: integer('user_id').notNull(),
  personKey: uuid('person_key').notNull().defaultRandom(),
  isOn: boolean('is_on').notNull().default(false),
  isNoticeShown: boolean('is_notice_shown').notNull().default(false),
  turnedOnAt: ts('turned_on_at'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const candidateBlockedCompanies = pgTable('candidate_blocked_companies', {
  id: id(),
  userId: integer('user_id').notNull(),
  companyId: integer('company_id'),
  name: varchar('name', { length: 200 }).notNull(),
  domain: varchar('domain', { length: 255 }),
  createdAt: createdAt(),
});

export const peopleViews = pgTable('people_views', {
  id: id(),
  companyId: integer('company_id').notNull(),
  viewerUserId: integer('viewer_user_id').notNull(),
  roleId: integer('role_id').notNull(),
  kind: varchar('kind', { length: 10 }).$type<'search' | 'open'>().notNull(),
  candidateUserId: integer('candidate_user_id'),
  resultCount: integer('result_count'),
  createdAt: createdAt(),
});

export const peopleInvitations = pgTable('people_invitations', {
  id: id(),
  companyId: integer('company_id').notNull(),
  roleId: integer('role_id').notNull(),
  candidateUserId: integer('candidate_user_id').notNull(),
  invitedByUserId: integer('invited_by_user_id').notNull(),
  note: varchar('note', { length: 600 }).notNull(),
  status: varchar('status', { length: 10 }).$type<InviteStatus>().notNull().default('waiting'),
  answeredAt: ts('answered_at'),
  /** What the search showed the team when it invited them. Taken away when they say no. */
  card: jsonb('card').$type<PersonCard>(),
  /** Null until they say yes. */
  candidateName: varchar('candidate_name', { length: 120 }),
  reportReason: varchar('report_reason', { length: 20 }).$type<ReportReason>(),
  reportedAt: ts('reported_at'),
  reportSettledAt: ts('report_settled_at'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const peopleInvitationMessages = pgTable('people_invitation_messages', {
  id: id(),
  invitationId: integer('invitation_id').notNull(),
  senderUserId: integer('sender_user_id').notNull(),
  senderSide: varchar('sender_side', { length: 10 }).$type<MessageSide>().notNull(),
  body: varchar('body', { length: 4000 }).notNull(),
  seenAt: ts('seen_at'),
  createdAt: createdAt(),
});
