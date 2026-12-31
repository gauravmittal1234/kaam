import { char, date, integer, pgTable, smallint, timestamp, varchar } from 'drizzle-orm/pg-core';
import type { Engagement, RatePeriod } from '@/lib/engagement';
import type { OfferSource, OfferStatus } from './types';

/** Drizzle definition for offers. The SQL in `drizzle/` is the source of truth. */

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export const offers = pgTable('offers', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity({ startWith: 100 }),
  source: varchar('source', { length: 10 }).$type<OfferSource>().notNull(),
  candidateUserId: integer('candidate_user_id').notNull(),
  applicationId: integer('application_id'),
  companyId: integer('company_id'),
  madeByUserId: integer('made_by_user_id'),
  pitchId: integer('pitch_id'),
  companyName: varchar('company_name', { length: 200 }).notNull(),
  roleTitle: varchar('role_title', { length: 300 }).notNull(),
  status: varchar('status', { length: 10 }).$type<OfferStatus>().notNull().default('open'),
  engagement: varchar('engagement', { length: 10 }).$type<Engagement>().notNull(),
  /** What the amounts below are in, whole units of it. */
  currency: char('currency', { length: 3 }).notNull().default('INR'),
  fixedYearly: integer('fixed_yearly'),
  variableYearly: integer('variable_yearly'),
  joiningBonus: integer('joining_bonus'),
  esopText: varchar('esop_text', { length: 1000 }).notNull().default(''),
  rate: integer('rate'),
  ratePeriod: varchar('rate_period', { length: 10 }).$type<RatePeriod>(),
  lengthMonths: smallint('length_months'),
  startDate: date('start_date', { mode: 'string' }),
  answerBy: date('answer_by', { mode: 'string' }),
  note: varchar('note', { length: 2000 }).notNull().default(''),
  answeredAt: ts('answered_at'),
  teamToldAt: ts('team_told_at'),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
  deletedAt: ts('deleted_at'),
});
