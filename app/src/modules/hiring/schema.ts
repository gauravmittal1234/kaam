import {
  boolean,
  char,
  date,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  varchar,
} from 'drizzle-orm/pg-core';

/**
 * Drizzle definitions for the hiring side. The SQL in `drizzle/` is the source of truth.
 *
 * Nothing here holds what a candidate earns or asks for, and nothing may: an application
 * is a copy of what the candidate chose to send, and that is all the hiring side reads.
 */

const id = () => integer('id').primaryKey().generatedAlwaysAsIdentity({ startWith: 100 });
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const createdAt = () => ts('created_at').notNull().defaultNow();
const updatedAt = () => ts('updated_at').notNull().defaultNow();

import type { QuestionKind } from './question-rules';
import type {
  ApplicationSource,
  ApplicationStage,
  ApplyMethod,
  MessageSide,
  WorkMode,
} from './constants';

export {
  APPLICATION_SOURCES,
  APPLICATION_STAGES,
  APPLY_METHODS,
  WORK_MODES,
  type ApplicationSource,
  type ApplicationStage,
  type ApplyMethod,
  type MessageSide,
  type WorkMode,
} from './constants';

export const hiringProfiles = pgTable('hiring_profiles', {
  id: id(),
  userId: integer('user_id').notNull(),
  jobTitle: varchar('job_title', { length: 120 }).notNull(),
  workEmail: varchar('work_email', { length: 320 }),
  workEmailVerifiedAt: ts('work_email_verified_at'),
  workEmailRecheckedAt: ts('work_email_rechecked_at'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const HELD_COMPANY_STATUSES = ['waiting', 'attached', 'created', 'refused'] as const;
export type HeldCompanyStatus = (typeof HELD_COMPANY_STATUSES)[number];

export const heldCompanies = pgTable('held_companies', {
  id: id(),
  userId: integer('user_id').notNull(),
  name: varchar('name', { length: 200 }).notNull(),
  emailDomain: varchar('email_domain', { length: 255 }).notNull(),
  matchedCompanyId: integer('matched_company_id').notNull(),
  status: varchar('status', { length: 20 }).$type<HeldCompanyStatus>().notNull().default('waiting'),
  resolvedAt: ts('resolved_at'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** People staff stopped from acting for a company. Only a keyed hash of the address is kept. */
export const removedCompanyPeople = pgTable('removed_company_people', {
  id: id(),
  companyId: integer('company_id').notNull(),
  userId: integer('user_id').notNull(),
  workEmailHash: char('work_email_hash', { length: 64 }),
  removedBy: varchar('removed_by', { length: 60 }).notNull(),
  liftedAt: ts('lifted_at'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const workEmailCodes = pgTable('work_email_codes', {
  id: id(),
  userId: integer('user_id').notNull(),
  email: varchar('email', { length: 320 }).notNull(),
  companyId: integer('company_id'),
  newCompanyName: varchar('new_company_name', { length: 200 }),
  codeHash: char('code_hash', { length: 64 }).notNull(),
  ipHash: char('ip_hash', { length: 64 }),
  attemptCount: smallint('attempt_count').notNull().default(0),
  expiresAt: ts('expires_at').notNull(),
  consumedAt: ts('consumed_at'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const postedRoles = pgTable('posted_roles', {
  id: id(),
  roleId: integer('role_id').notNull(),
  companyId: integer('company_id').notNull(),
  postedByUserId: integer('posted_by_user_id').notNull(),
  workMode: varchar('work_mode', { length: 10 }).$type<WorkMode>().notNull(),
  location: varchar('location', { length: 200 }).notNull(),
  description: text('description').notNull(),
  experienceMinYears: smallint('experience_min_years'),
  experienceMaxYears: smallint('experience_max_years'),
  applyMethod: varchar('apply_method', { length: 10 }).$type<ApplyMethod>().notNull(),
  applyLink: varchar('apply_link', { length: 1000 }),
  /** The company lets search engines list it: it then has a public page while it is open. */
  mayBeListed: boolean('may_be_listed').notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const postedRoleSkills = pgTable('posted_role_skills', {
  id: id(),
  postedRoleId: integer('posted_role_id').notNull(),
  name: varchar('name', { length: 60 }).notNull(),
  position: smallint('position').notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: ts('deleted_at'),
});

export const applications = pgTable('applications', {
  id: id(),
  roleId: integer('role_id').notNull(),
  companyId: integer('company_id').notNull(),
  candidateUserId: integer('candidate_user_id').notNull(),
  pitchId: integer('pitch_id').notNull(),
  source: varchar('source', { length: 12 }).$type<ApplicationSource>().notNull(),
  stage: varchar('stage', { length: 20 }).$type<ApplicationStage>().notNull().default('new'),
  stageChangedAt: ts('stage_changed_at').notNull().defaultNow(),
  candidateName: varchar('candidate_name', { length: 120 }).notNull(),
  emailSubject: varchar('email_subject', { length: 300 }).notNull(),
  emailBody: text('email_body').notNull(),
  caseStudyTitle: varchar('case_study_title', { length: 200 }),
  caseStudyBody: text('case_study_body').notNull(),
  resumeBody: text('resume_body').notNull(),
  voiceIntroId: integer('voice_intro_id'),
  contentHash: char('content_hash', { length: 64 }).notNull(),
  // What the candidate ticked to share, as it was then. Null or false: not shared.
  sharedNoticeDays: smallint('shared_notice_days'),
  sharedCity: varchar('shared_city', { length: 80 }),
  isOpenToMove: boolean('is_open_to_move').notNull().default(false),
  // Read from the resume above, so that the database can compare years: `workedOf`.
  workedMonths: smallint('worked_months'),
  isWorking: boolean('is_working').notNull().default(false),
  workedReadOn: date('worked_read_on', { mode: 'string' }),
  // Set when the team proposed an interview or made an offer: the candidate can then write.
  repliesOpenedAt: ts('replies_opened_at'),
  // The newest event the candidate has been shown: a later stage is news to them.
  stageSeenEventId: integer('stage_seen_event_id'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const applicationEvents = pgTable('application_events', {
  id: id(),
  applicationId: integer('application_id').notNull(),
  kind: varchar('kind', { length: 16 }).$type<'received' | 'stage_changed'>().notNull(),
  stage: varchar('stage', { length: 20 }).$type<ApplicationStage>(),
  /** What the team added for the candidate when it declined. */
  note: varchar('note', { length: 400 }),
  occurredAt: ts('occurred_at').notNull().defaultNow(),
  createdAt: createdAt(),
});

export const applicationNotes = pgTable('application_notes', {
  id: id(),
  applicationId: integer('application_id').notNull(),
  authorUserId: integer('author_user_id').notNull(),
  body: varchar('body', { length: 4000 }).notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: ts('deleted_at'),
});

export const applicationMessages = pgTable('application_messages', {
  id: id(),
  applicationId: integer('application_id').notNull(),
  senderUserId: integer('sender_user_id').notNull(),
  senderSide: varchar('sender_side', { length: 10 }).$type<MessageSide>().notNull(),
  body: varchar('body', { length: 4000 }).notNull(),
  seenAt: ts('seen_at'),
  /** The candidate said it needs no answer. */
  answerDismissedAt: ts('answer_dismissed_at'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const roleQuestions = pgTable('role_questions', {
  id: id(),
  roleId: integer('role_id').notNull(),
  position: smallint('position').notNull(),
  kind: varchar('kind', { length: 10 }).$type<QuestionKind>().notNull(),
  prompt: varchar('prompt', { length: 200 }).notNull(),
  options: jsonb('options').$type<string[]>().notNull().default([]),
  isRequired: boolean('is_required').notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: ts('deleted_at'),
});

export const applicationAnswers = pgTable('application_answers', {
  id: id(),
  applicationId: integer('application_id').notNull(),
  roleQuestionId: integer('role_question_id').notNull(),
  answer: varchar('answer', { length: 1000 }).notNull(),
  createdAt: createdAt(),
});

export const roleCriteria = pgTable('role_criteria', {
  id: id(),
  roleId: integer('role_id').notNull(),
  position: smallint('position').notNull(),
  name: varchar('name', { length: 60 }).notNull(),
  hint: varchar('hint', { length: 200 }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: ts('deleted_at'),
});

export const applicationScorecards = pgTable('application_scorecards', {
  id: id(),
  applicationId: integer('application_id').notNull(),
  authorUserId: integer('author_user_id').notNull(),
  /** Null: a draft, which only its author knows of. */
  submittedAt: ts('submitted_at'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const applicationScores = pgTable('application_scores', {
  id: id(),
  scorecardId: integer('scorecard_id').notNull(),
  roleCriterionId: integer('role_criterion_id').notNull(),
  score: smallint('score'),
  evidence: varchar('evidence', { length: 1000 }).notNull().default(''),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});
