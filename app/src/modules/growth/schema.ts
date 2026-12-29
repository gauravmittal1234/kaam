import { boolean, integer, pgTable, text, timestamp, varchar } from 'drizzle-orm/pg-core';
import type { VouchStatus } from './vouch-rules';

/**
 * Drizzle definitions for the four loops. The SQL in `drizzle/20261230_0400` to `0404` is the
 * source of truth. Only this module reads or writes them.
 */
const id = () => integer('id').primaryKey().generatedAlwaysAsIdentity({ startWith: 100 });
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const stamps = {
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
};

export const pitchArrivals = pgTable('pitch_arrivals', {
  id: id(),
  userId: integer('user_id'),
  pitchId: integer('pitch_id'),
  companyId: integer('company_id').notNull(),
  arrivedAt: ts('arrived_at').notNull(),
  joinedAt: ts('joined_at'),
  isFirstThere: boolean('is_first_there').notNull().default(false),
  closedAt: ts('closed_at'),
  ...stamps,
});

export const roleShares = pgTable('role_shares', {
  id: id(),
  roleId: integer('role_id').notNull(),
  companyId: integer('company_id').notNull(),
  userId: integer('user_id'),
  code: varchar('code', { length: 24 }).notNull(),
  sharedAt: ts('shared_at'),
  ...stamps,
});

export const roleShareVisits = pgTable('role_share_visits', {
  id: id(),
  shareId: integer('share_id').notNull(),
  visitedAt: ts('visited_at').notNull(),
});

export const roleShareArrivals = pgTable('role_share_arrivals', {
  id: id(),
  shareId: integer('share_id').notNull(),
  roleId: integer('role_id').notNull(),
  candidateUserId: integer('candidate_user_id'),
  arrivedAt: ts('arrived_at').notNull(),
  appliedAt: ts('applied_at'),
  ...stamps,
});

export const friendLinks = pgTable('friend_links', {
  id: id(),
  userId: integer('user_id').notNull(),
  code: varchar('code', { length: 24 }).notNull(),
  nudgeShownAt: ts('nudge_shown_at'),
  nudgeClosedAt: ts('nudge_closed_at'),
  ...stamps,
});

export const friendLinkVisits = pgTable('friend_link_visits', {
  id: id(),
  linkId: integer('link_id'),
  visitedAt: ts('visited_at').notNull(),
});

export const friendJoins = pgTable('friend_joins', {
  id: id(),
  inviterUserId: integer('inviter_user_id'),
  friendUserId: integer('friend_user_id'),
  joinedAt: ts('joined_at').notNull(),
  firstPitchAt: ts('first_pitch_at'),
  ...stamps,
});

export const vouches = pgTable('vouches', {
  id: id(),
  applicationId: integer('application_id').notNull(),
  companyId: integer('company_id').notNull(),
  candidateUserId: integer('candidate_user_id').notNull(),
  authorUserId: integer('author_user_id'),
  line: varchar('line', { length: 200 }).notNull(),
  saw: text('saw').array().notNull(),
  mayNameCompany: boolean('may_name_company').notNull().default(false),
  status: varchar('status', { length: 10 }).$type<VouchStatus>().notNull().default('waiting'),
  decidedAt: ts('decided_at'),
  ...stamps,
});
