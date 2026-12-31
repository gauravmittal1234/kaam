import {
  boolean,
  integer,
  jsonb,
  pgTable,
  smallint,
  timestamp,
  varchar,
} from 'drizzle-orm/pg-core';

/**
 * Drizzle definitions for the profile tables. The SQL in `drizzle/` is the source of
 * truth; these mirror it. The private pay table is deliberately not here: see
 * `./private-pay.ts`.
 */

const id = () => integer('id').primaryKey().generatedAlwaysAsIdentity({ startWith: 100 });
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const createdAt = () => ts('created_at').notNull().defaultNow();
const updatedAt = () => ts('updated_at').notNull().defaultNow();

export const RESUME_SOURCES = ['pdf', 'docx', 'text', 'linkedin'] as const;
export type ResumeSource = (typeof RESUME_SOURCES)[number];

export const PARSE_STATUSES = ['queued', 'parsing', 'parsed', 'unreadable', 'failed'] as const;
export type ParseStatus = (typeof PARSE_STATUSES)[number];

export const ITEM_ORIGINS = ['resume', 'candidate'] as const;
/** `resume`: read from the resume and confirmed unchanged. `candidate`: typed or edited. */
export type ItemOrigin = (typeof ITEM_ORIGINS)[number];

export const PREFERENCE_KINDS = [
  'role_title',
  'location',
  'industry',
  'funding_stage',
  'company_size',
  'engagement',
] as const;
export type PreferenceKind = (typeof PREFERENCE_KINDS)[number];

export const resumeFiles = pgTable('resume_files', {
  id: id(),
  userId: integer('user_id').notNull(),
  source: varchar('source', { length: 10 }).$type<ResumeSource>().notNull(),
  storageKey: varchar('storage_key', { length: 200 }).notNull(),
  textStorageKey: varchar('text_storage_key', { length: 200 }),
  byteSize: integer('byte_size').notNull(),
  parseStatus: varchar('parse_status', { length: 20 })
    .$type<ParseStatus>()
    .notNull()
    .default('queued'),
  parseError: varchar('parse_error', { length: 40 }),
  /** Unconfirmed. Always read through `resumeDraftSchema`. */
  parsedDraft: jsonb('parsed_draft').$type<unknown>(),
  parsedAt: ts('parsed_at'),
  confirmedAt: ts('confirmed_at'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: ts('deleted_at'),
});

export const candidateProfiles = pgTable('candidate_profiles', {
  id: id(),
  userId: integer('user_id').notNull(),
  fullName: varchar('full_name', { length: 120 }).notNull(),
  headline: varchar('headline', { length: 200 }),
  location: varchar('location', { length: 120 }),
  summary: varchar('summary', { length: 2000 }),
  resumeFileId: integer('resume_file_id'),
  confirmedAt: ts('confirmed_at').notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: ts('deleted_at'),
});

export const experienceEntries = pgTable('experience_entries', {
  id: id(),
  candidateProfileId: integer('candidate_profile_id').notNull(),
  companyName: varchar('company_name', { length: 200 }).notNull(),
  title: varchar('title', { length: 200 }).notNull(),
  location: varchar('location', { length: 120 }),
  startYear: smallint('start_year'),
  startMonth: smallint('start_month'),
  endYear: smallint('end_year'),
  endMonth: smallint('end_month'),
  isCurrent: boolean('is_current').notNull().default(false),
  position: smallint('position').notNull(),
  origin: varchar('origin', { length: 20 }).$type<ItemOrigin>().notNull(),
  sourceQuote: varchar('source_quote', { length: 600 }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: ts('deleted_at'),
});

export const experienceHighlights = pgTable('experience_highlights', {
  id: id(),
  experienceEntryId: integer('experience_entry_id').notNull(),
  body: varchar('body', { length: 600 }).notNull(),
  position: smallint('position').notNull(),
  origin: varchar('origin', { length: 20 }).$type<ItemOrigin>().notNull(),
  sourceQuote: varchar('source_quote', { length: 600 }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: ts('deleted_at'),
});

export const educationEntries = pgTable('education_entries', {
  id: id(),
  candidateProfileId: integer('candidate_profile_id').notNull(),
  institution: varchar('institution', { length: 200 }).notNull(),
  degree: varchar('degree', { length: 200 }),
  fieldOfStudy: varchar('field_of_study', { length: 200 }),
  startYear: smallint('start_year'),
  endYear: smallint('end_year'),
  position: smallint('position').notNull(),
  origin: varchar('origin', { length: 20 }).$type<ItemOrigin>().notNull(),
  sourceQuote: varchar('source_quote', { length: 600 }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: ts('deleted_at'),
});

export const candidateSkills = pgTable('candidate_skills', {
  id: id(),
  candidateProfileId: integer('candidate_profile_id').notNull(),
  name: varchar('name', { length: 80 }).notNull(),
  position: smallint('position').notNull(),
  origin: varchar('origin', { length: 20 }).$type<ItemOrigin>().notNull(),
  sourceQuote: varchar('source_quote', { length: 600 }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: ts('deleted_at'),
});

export const candidatePreferences = pgTable('candidate_preferences', {
  id: id(),
  userId: integer('user_id').notNull(),
  isOpenToRemote: boolean('is_open_to_remote').notNull().default(false),
  noticePeriodDays: smallint('notice_period_days'),
  /** Which years of work forms get, where their words and their dates differ. */
  yearsForForms: varchar('years_for_forms', { length: 7 }).$type<'said' | 'counted'>(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const candidatePreferenceItems = pgTable('candidate_preference_items', {
  id: id(),
  candidatePreferenceId: integer('candidate_preference_id').notNull(),
  kind: varchar('kind', { length: 20 }).$type<PreferenceKind>().notNull(),
  value: varchar('value', { length: 120 }).notNull(),
  position: smallint('position').notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: ts('deleted_at'),
});

export const voiceIntros = pgTable('voice_intros', {
  id: id(),
  userId: integer('user_id').notNull(),
  storageKey: varchar('storage_key', { length: 200 }).notNull(),
  contentType: varchar('content_type', { length: 100 }).notNull(),
  byteSize: integer('byte_size').notNull(),
  durationSeconds: smallint('duration_seconds').notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: ts('deleted_at'),
});
