import { boolean, integer, jsonb, pgTable, text, timestamp, varchar } from 'drizzle-orm/pg-core';

/** Drizzle definitions for interview preparation. The SQL in `drizzle/` is the source of truth. */

const id = () => integer('id').primaryKey().generatedAlwaysAsIdentity({ startWith: 100 });
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export type BriefStatus = 'queued' | 'running' | 'ready' | 'failed';
export type PrepStatus = 'researching' | 'writing' | 'ready' | 'failed';

export const companyBriefs = pgTable('company_briefs', {
  id: id(),
  companyKey: varchar('company_key', { length: 500 }).notNull(),
  companyName: varchar('company_name', { length: 200 }).notNull(),
  websiteDomain: varchar('website_domain', { length: 253 }),
  status: varchar('status', { length: 8 }).$type<BriefStatus>().notNull().default('queued'),
  /** Always read through `briefSchema`. */
  content: jsonb('content').$type<unknown>(),
  /** Always read through `sourcesSchema`. */
  sources: jsonb('sources').$type<unknown>().notNull().default([]),
  /** One of the searches did not work, so it is used again only for a few hours. */
  isPartial: boolean('is_partial').notNull().default(false),
  researchedAt: ts('researched_at'),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const interviewPreps = pgTable('interview_preps', {
  id: id(),
  userId: integer('user_id').notNull(),
  roleId: integer('role_id'),
  interviewId: integer('interview_id'),
  companyName: varchar('company_name', { length: 200 }).notNull(),
  websiteDomain: varchar('website_domain', { length: 253 }),
  roleTitle: varchar('role_title', { length: 300 }).notNull(),
  jobText: text('job_text').notNull().default(''),
  aboutInterview: varchar('about_interview', { length: 1000 }).notNull().default(''),
  status: varchar('status', { length: 12 }).$type<PrepStatus>().notNull().default('researching'),
  failure: varchar('failure', { length: 300 }),
  briefId: integer('brief_id').notNull(),
  /** Always read through `packSchema`. */
  content: jsonb('content').$type<unknown>(),
  contentBriefId: integer('content_brief_id'),
  writtenAt: ts('written_at'),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
  deletedAt: ts('deleted_at'),
});

export const interviewPrepRuns = pgTable('interview_prep_runs', {
  id: id(),
  userId: integer('user_id').notNull(),
  prepId: integer('prep_id').notNull(),
  createdAt: ts('created_at').notNull().defaultNow(),
});
