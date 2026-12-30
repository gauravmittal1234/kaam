import { date, jsonb, pgTable, timestamp } from 'drizzle-orm/pg-core';
import type { ReportFacts } from './report';

/** The SQL in `drizzle/` is the source of truth. A row is written once and never changed. */
export const hiringReports = pgTable('hiring_reports', {
  /** Its first day, "2026-12-01". */
  month: date('month').primaryKey(),
  countedAt: timestamp('counted_at', { withTimezone: true }).notNull(),
  facts: jsonb('facts').$type<ReportFacts>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
