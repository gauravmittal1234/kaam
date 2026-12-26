import { date, integer, pgTable, timestamp, varchar } from 'drizzle-orm/pg-core';

/**
 * Drizzle definition for where company facts came from. The `companies` table itself
 * is defined in `@/lib/db/schema`. The SQL in `drizzle/` is the source of truth.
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
