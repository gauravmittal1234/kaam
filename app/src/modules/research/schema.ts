import { integer, pgTable, smallint, text, timestamp, varchar } from 'drizzle-orm/pg-core';

/** Drizzle definitions for company research. The SQL in `drizzle/` is the source of truth. */

const id = () => integer('id').primaryKey().generatedAlwaysAsIdentity({ startWith: 100 });
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export const RESEARCH_STATUSES = ['ok', 'empty', 'no_website', 'failed'] as const;
export type ResearchStatus = (typeof RESEARCH_STATUSES)[number];

export const RESEARCH_PAGE_KINDS = ['home', 'about', 'blog', 'careers'] as const;
export type ResearchPageKind = (typeof RESEARCH_PAGE_KINDS)[number];

export const companyResearchRuns = pgTable('company_research_runs', {
  id: id(),
  companyId: integer('company_id').notNull(),
  status: varchar('status', { length: 12 }).$type<ResearchStatus>().notNull(),
  fetchedAt: ts('fetched_at').notNull(),
  pageCount: smallint('page_count').notNull().default(0),
  error: varchar('error', { length: 200 }),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const companyResearchPages = pgTable('company_research_pages', {
  id: id(),
  companyId: integer('company_id').notNull(),
  url: varchar('url', { length: 500 }).notNull(),
  kind: varchar('kind', { length: 10 }).$type<ResearchPageKind>().notNull(),
  title: varchar('title', { length: 300 }),
  text: text('text').notNull(),
  contactEmails: varchar('contact_emails', { length: 255 }).array().notNull().default([]),
  fetchedAt: ts('fetched_at').notNull(),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
  deletedAt: ts('deleted_at'),
});
