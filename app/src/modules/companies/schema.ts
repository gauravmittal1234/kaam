import { char, customType, date, integer, pgTable, timestamp, varchar } from 'drizzle-orm/pg-core';

/**
 * Drizzle definitions for where company facts came from, and for logos. The `companies`
 * table itself is defined in `@/lib/db/schema`. The SQL in `drizzle/` is the source of truth.
 */

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export const FACT_FIELDS = [
  'name',
  'website_domain',
  'industry',
  'funding_stage',
  'size_band',
  'hq_location',
  'has_india_presence',
  'board',
] as const;
export type FactField = (typeof FACT_FIELDS)[number];

export const companyFactSources = pgTable('company_fact_sources', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity({ startWith: 100 }),
  companyId: integer('company_id').notNull(),
  field: varchar('field', { length: 30 }).$type<FactField>().notNull(),
  sourceText: varchar('source_text', { length: 300 }).notNull(),
  sourceUrl: varchar('source_url', { length: 500 }),
  checkedOn: date('checked_on', { mode: 'string' }),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

/** How the latest look for a logo ended. */
export type LogoOutcome = 'looking' | 'found' | 'no_icon' | 'blocked' | 'unreachable' | 'failed';

const bytea = customType<{ data: Uint8Array; driverData: Buffer }>({
  dataType: () => 'bytea',
  toDriver: (bytes) => Buffer.from(bytes),
});

export const companyLogos = pgTable('company_logos', {
  companyId: integer('company_id').primaryKey(),
  websiteDomain: varchar('website_domain', { length: 255 }).notNull(),
  lookedAt: ts('looked_at').notNull(),
  outcome: varchar('outcome', { length: 20 }).$type<LogoOutcome>().notNull(),
  contentHash: char('content_hash', { length: 64 }),
  image: bytea('image'),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});
