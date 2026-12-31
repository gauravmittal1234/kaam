import {
  boolean,
  char,
  integer,
  pgTable,
  smallint,
  text,
  timestamp,
  varchar,
} from 'drizzle-orm/pg-core';
import { JOB_BOARD_IDS } from '@/lib/job-boards';
import type { Engagement } from '@/lib/engagement';

/** Drizzle definitions for roles. The SQL in `drizzle/` is the source of truth. */

const id = () => integer('id').primaryKey().generatedAlwaysAsIdentity({ startWith: 100 });
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

/**
 * 'added' and 'direct' belong to one candidate (`ownerUserId`) and nobody else sees them:
 * a posting they pasted, and the work they would do at a company that has posted none.
 */
export const ROLE_PROVIDERS = [...JOB_BOARD_IDS, 'manual', 'kaam', 'added', 'direct'] as const;
export type RoleProvider = (typeof ROLE_PROVIDERS)[number];

export const INDIA_FITS = ['india', 'remote_india', 'remote_unclear', 'elsewhere'] as const;
export type IndiaFit = (typeof INDIA_FITS)[number];

export const PAY_INTERVALS = [
  'year',
  'month',
  'week',
  'day',
  'hour',
  'project',
  'unstated',
] as const;
export type RolePayInterval = (typeof PAY_INTERVALS)[number];

export const SYNC_STATUSES = ['running', 'succeeded', 'failed'] as const;
export type SyncStatus = (typeof SYNC_STATUSES)[number];

export const roles = pgTable('roles', {
  id: id(),
  companyId: integer('company_id').notNull(),
  provider: varchar('provider', { length: 20 }).$type<RoleProvider>().notNull(),
  externalId: varchar('external_id', { length: 200 }).notNull(),
  /** The one candidate who sees it. NULL: everybody. */
  ownerUserId: integer('owner_user_id'),
  title: varchar('title', { length: 300 }).notNull(),
  department: varchar('department', { length: 200 }),
  employmentType: varchar('employment_type', { length: 40 }),
  /** NULL: the posting does not say. */
  engagement: varchar('engagement', { length: 20 }).$type<Engagement>(),
  contractMonths: smallint('contract_months'),
  isRemote: boolean('is_remote'),
  /** Always 'elsewhere' for an owned role, so that matching never reads it. See `loadRole`. */
  indiaFit: varchar('india_fit', { length: 20 }).$type<IndiaFit>().notNull(),
  descriptionText: text('description_text').notNull(),
  applyUrl: varchar('apply_url', { length: 1000 }).notNull(),
  postedAt: ts('posted_at'),
  sourceUpdatedAt: ts('source_updated_at'),
  payMin: integer('pay_min'),
  payMax: integer('pay_max'),
  payCurrency: char('pay_currency', { length: 3 }),
  payInterval: varchar('pay_interval', { length: 10 }).$type<RolePayInterval>(),
  contentHash: char('content_hash', { length: 64 }).notNull(),
  /** What the board's list said when the description was read. See `FeedRole.listHash`. */
  listHash: char('list_hash', { length: 64 }),
  duplicateOfRoleId: integer('duplicate_of_role_id'),
  firstSeenAt: ts('first_seen_at').notNull(),
  lastSeenAt: ts('last_seen_at').notNull(),
  missedSyncCount: smallint('missed_sync_count').notNull().default(0),
  closedAt: ts('closed_at'),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const roleLocations = pgTable('role_locations', {
  id: id(),
  roleId: integer('role_id').notNull(),
  name: varchar('name', { length: 200 }).notNull(),
  indiaCity: varchar('india_city', { length: 60 }),
  isIndia: boolean('is_india').notNull(),
  /** The posting for this place, when it is not the role's own. */
  applyUrl: varchar('apply_url', { length: 1000 }),
  position: smallint('position').notNull(),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
  deletedAt: ts('deleted_at'),
});

export const roleSyncRuns = pgTable('role_sync_runs', {
  id: id(),
  companyId: integer('company_id').notNull(),
  status: varchar('status', { length: 20 }).$type<SyncStatus>().notNull().default('running'),
  startedAt: ts('started_at').notNull().defaultNow(),
  finishedAt: ts('finished_at'),
  fetchedCount: integer('fetched_count').notNull().default(0),
  skippedCount: integer('skipped_count').notNull().default(0),
  newCount: integer('new_count').notNull().default(0),
  updatedCount: integer('updated_count').notNull().default(0),
  closedCount: integer('closed_count').notNull().default(0),
  reopenedCount: integer('reopened_count').notNull().default(0),
  onBoard: integer('on_board'),
  error: varchar('error', { length: 500 }),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

/** What each board sent with its last full answer. See `BoardStamp`. */
export const boardStamps = pgTable('board_stamps', {
  companyId: integer('company_id').primaryKey(),
  board: varchar('board', { length: 130 }).notNull(),
  rules: smallint('rules').notNull(),
  etag: varchar('etag', { length: 500 }),
  lastModified: varchar('last_modified', { length: 500 }),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

/** Boards that told us to stay away: not asked again until the row is taken out by hand. */
export const boardStops = pgTable('board_stops', {
  companyId: integer('company_id').primaryKey(),
  board: varchar('board', { length: 130 }).notNull(),
  reason: varchar('reason', { length: 500 }).notNull(),
  /** No other board of the same system is read either. */
  stopsFamily: boolean('stops_family').notNull().default(true),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

/** Postings on a company's own board that ask for money or papers, and are not shown. */
export const refusedPostings = pgTable('refused_postings', {
  id: id(),
  companyId: integer('company_id').notNull(),
  provider: varchar('provider', { length: 20 }).$type<RoleProvider>().notNull(),
  externalId: varchar('external_id', { length: 200 }).notNull(),
  title: varchar('title', { length: 300 }).notNull(),
  reason: varchar('reason', { length: 20 }).$type<'money' | 'identity'>().notNull(),
  quote: varchar('quote', { length: 200 }).notNull(),
  listHash: char('list_hash', { length: 64 }),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});
