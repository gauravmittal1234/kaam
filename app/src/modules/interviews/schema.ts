import { boolean, integer, pgTable, smallint, timestamp, varchar } from 'drizzle-orm/pg-core';
import type { InterviewFormat, InterviewOutcome, InterviewSource, InterviewStatus } from './types';

/** Drizzle definitions for interviews. The SQL in `drizzle/` is the source of truth. */

const id = () => integer('id').primaryKey().generatedAlwaysAsIdentity({ startWith: 100 });
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export const interviews = pgTable('interviews', {
  id: id(),
  source: varchar('source', { length: 10 }).$type<InterviewSource>().notNull(),
  candidateUserId: integer('candidate_user_id').notNull(),
  applicationId: integer('application_id'),
  companyId: integer('company_id'),
  organiserUserId: integer('organiser_user_id'),
  pitchId: integer('pitch_id'),
  companyName: varchar('company_name', { length: 200 }).notNull(),
  roleTitle: varchar('role_title', { length: 300 }).notNull(),
  status: varchar('status', { length: 14 }).$type<InterviewStatus>().notNull(),
  format: varchar('format', { length: 10 }).$type<InterviewFormat>().notNull(),
  place: varchar('place', { length: 500 }).notNull().default(''),
  attendees: varchar('attendees', { length: 500 }).notNull().default(''),
  note: varchar('note', { length: 1000 }).notNull().default(''),
  durationMinutes: smallint('duration_minutes').notNull(),
  round: smallint('round').notNull().default(1),
  sequence: smallint('sequence').notNull().default(0),
  startsAt: ts('starts_at'),
  endsAt: ts('ends_at'),
  bookedAt: ts('booked_at'),
  /** Someone else takes it: it may stand beside another of the same organiser. */
  mayOverlap: boolean('may_overlap').notNull().default(false),
  givenUpStartsAt: ts('given_up_starts_at'),
  givenUpEndsAt: ts('given_up_ends_at'),
  changeNote: varchar('change_note', { length: 500 }).notNull().default(''),
  cancelledBy: varchar('cancelled_by', { length: 10 }).$type<'hiring' | 'candidate'>(),
  /** What the candidate said of it once it was over. No company sees it. */
  outcome: varchar('outcome', { length: 10 }).$type<InterviewOutcome>(),
  outcomeAt: ts('outcome_at'),
  remindedDayAt: ts('reminded_day_at'),
  remindedHourAt: ts('reminded_hour_at'),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
  deletedAt: ts('deleted_at'),
});

export const interviewSlots = pgTable('interview_slots', {
  id: id(),
  interviewId: integer('interview_id').notNull(),
  round: smallint('round').notNull(),
  startsAt: ts('starts_at').notNull(),
  mayOverlap: boolean('may_overlap').notNull().default(false),
  createdAt: ts('created_at').notNull().defaultNow(),
});
