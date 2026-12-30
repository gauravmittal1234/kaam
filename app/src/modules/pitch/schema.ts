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
  unique,
  varchar,
} from 'drizzle-orm/pg-core';
import type { AddressProvenance, FinderConfidence, FinderDepartment } from '@/ports/email-finder';

/** Drizzle definitions for pitches. The SQL in `drizzle/` is the source of truth. */

const id = () => integer('id').primaryKey().generatedAlwaysAsIdentity({ startWith: 100 });
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

/** 'applied': the candidate applied on another site, and no pitch is written. */
export const PITCH_STATUSES = [
  'drafting',
  'needs_review',
  'approved',
  'failed',
  'applied',
] as const;
export type PitchStatus = (typeof PITCH_STATUSES)[number];

/** `waiting`: everything is read, and the candidate's own AI is to write it. */
export const PITCH_STAGES = [
  'queued',
  'research',
  'waiting',
  'writing',
  'checking',
  'done',
] as const;
export type PitchStage = (typeof PITCH_STAGES)[number];

export const CHECK_STATUSES = ['idle', 'running', 'failed'] as const;
export type CheckStatus = (typeof CHECK_STATUSES)[number];

export const SIZE_TIERS = ['small', 'mid', 'large'] as const;
export type SizeTier = (typeof SIZE_TIERS)[number];

export const DOC_KINDS = ['email', 'case_study', 'resume'] as const;
export type DocKind = (typeof DOC_KINDS)[number];

/** Who writes a pitch: Rolish with its own AI, or the candidate's. */
export const WRITERS = ['rolish', 'own_ai'] as const;
export type Writer = (typeof WRITERS)[number];

export const DOC_AUTHORS = ['ai', 'candidate', 'own_ai'] as const;
export type DocAuthor = (typeof DOC_AUTHORS)[number];

export const CLAIM_STATUSES = ['supported', 'not_supported', 'no_evidence'] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

/** `rule`: code found the quote and compared it. Nobody judged what it means. */
export type CheckedBy = 'ai' | 'rule';

export const SOURCE_KINDS = ['profile', 'job_post', 'company_facts', 'web_page'] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

export const RECIPIENT_TYPES = ['hiring_manager', 'recruiter', 'founder', 'careers_inbox'] as const;
export type RecipientType = (typeof RECIPIENT_TYPES)[number];

export type NameSource = 'job_post' | 'candidate' | 'finder';
export type EmailSource = 'job_post' | 'company_site' | 'candidate' | 'finder';
export type ApprovedSlot = 'to' | 'cc' | 'follow_up';
/** How a candidate sent a pitch themself. */
export const SELF_SENT_WAYS = [
  'company_page',
  'linkedin',
  'whatsapp',
  'own_email',
  'other',
] as const;
/** 'job_site' is never chosen from a list: it is an application saved from another site. */
export type SelfSentWay = (typeof SELF_SENT_WAYS)[number] | 'job_site';
/** Where they say it stands since. The same words as a pitch Rolish sent. */
export type SelfSentStage =
  'sent' | 'replied' | 'interview' | 'offer' | 'closed' | 'not_a_fit' | 'withdrawn';
/** `prepare` reads the company's site for the candidate's own AI; `own_save` is one try to save. */
export type RunKind = 'generate' | 'recheck' | 'prepare' | 'own_save';
export type RunStatus = 'queued' | 'running' | 'done' | 'failed';

export const pitches = pgTable('pitches', {
  id: id(),
  userId: integer('user_id').notNull(),
  roleId: integer('role_id').notNull(),
  companyId: integer('company_id').notNull(),
  /** To a company that has posted no job. The role holds the work they would do. */
  isDirect: boolean('is_direct').notNull().default(false),
  status: varchar('status', { length: 12 }).$type<PitchStatus>().notNull().default('drafting'),
  stage: varchar('stage', { length: 10 }).$type<PitchStage>().notNull().default('queued'),
  failure: varchar('failure', { length: 300 }),
  checkStatus: varchar('check_status', { length: 8 })
    .$type<CheckStatus>()
    .notNull()
    .default('idle'),
  sizeTier: varchar('size_tier', { length: 6 }).$type<SizeTier>(),
  sizeTierSource: varchar('size_tier_source', { length: 10 }).$type<'company' | 'candidate'>(),
  isVoiceIntroIncluded: boolean('is_voice_intro_included').notNull().default(false),
  approvedAt: ts('approved_at'),
  approvedHash: char('approved_hash', { length: 64 }),
  /** The name and voice intro the approval covered. Null: approved before these were kept. */
  approvedCandidateName: varchar('approved_candidate_name', { length: 120 }),
  approvedVoiceIntroId: integer('approved_voice_intro_id'),
  /** The contact line approved with the resume. Null: approved before it had one. */
  approvedContact: jsonb('approved_contact').$type<unknown>(),
  approvalVoidedAt: ts('approval_voided_at'),
  /** The candidate was told, on the screen they pressed Send on, that it also goes to Rolish. */
  isRolishNoticeShown: boolean('is_kaam_notice_shown').notNull().default(false),
  /** What they ticked to share with that team when they pressed Send. See `lib/shared-facts`. */
  sharedNoticeDays: smallint('shared_notice_days'),
  sharedCity: varchar('shared_city', { length: 80 }),
  isOpenToMove: boolean('is_open_to_move').notNull().default(false),
  /** The topics weighed for the case study. Always read through `storedTopicsSchema`. */
  studyTopics: jsonb('study_topics').$type<unknown>(),
  /** The one the candidate asked for instead, until the study about it is written. */
  wantedTopic: varchar('wanted_topic', { length: 200 }),
  writer: varchar('writer', { length: 8 }).$type<Writer>().notNull().default('rolish'),
  /** Pages their own AI says it read. Always read through `ownPagesSchema`. */
  ownPages: jsonb('own_pages').$type<unknown>(),
  sentAt: ts('sent_at'),
  /** The candidate's word that they sent it themself. Rolish sent nothing: `sentAt` stays null. */
  selfSentOn: date('self_sent_on', { mode: 'string' }),
  selfSentVia: varchar('self_sent_via', { length: 12 }).$type<SelfSentWay>(),
  selfSentStage: varchar('self_sent_stage', { length: 10 }).$type<SelfSentStage>(),
  /** They applied on another site: the day, and the site's name. Stays when a pitch is written. */
  appliedOn: date('applied_on', { mode: 'string' }),
  appliedSite: varchar('applied_site', { length: 60 }),
  /** Set while the first email is being sent: nothing about the pitch may change. */
  sendLockedAt: ts('send_locked_at'),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
  deletedAt: ts('deleted_at'),
});

export const pitchRuns = pgTable('pitch_runs', {
  id: id(),
  pitchId: integer('pitch_id').notNull(),
  userId: integer('user_id').notNull(),
  kind: varchar('kind', { length: 10 }).$type<RunKind>().notNull(),
  status: varchar('status', { length: 8 }).$type<RunStatus>().notNull().default('queued'),
  finishedAt: ts('finished_at'),
  error: varchar('error', { length: 300 }),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const pitchDocumentVersions = pgTable('pitch_document_versions', {
  id: id(),
  pitchId: integer('pitch_id').notNull(),
  kind: varchar('kind', { length: 10 }).$type<DocKind>().notNull(),
  versionNo: smallint('version_no').notNull(),
  author: varchar('author', { length: 10 }).$type<DocAuthor>().notNull(),
  restoredFromVersion: smallint('restored_from_version'),
  title: varchar('title', { length: 200 }),
  body: text('body').notNull(),
  /** Always read through `uncheckedSchema`. */
  uncheckedSentences: jsonb('unchecked_sentences').$type<unknown>().notNull().default([]),
  checkedAt: ts('checked_at'),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const pitchClaims = pgTable('pitch_claims', {
  id: id(),
  pitchId: integer('pitch_id').notNull(),
  documentVersionId: integer('document_version_id').notNull(),
  sentence: text('sentence').notNull(),
  claim: varchar('claim', { length: 600 }).notNull(),
  sourceKind: varchar('source_kind', { length: 14 }).$type<SourceKind>(),
  sourceLabel: varchar('source_label', { length: 200 }),
  sourceUrl: varchar('source_url', { length: 500 }),
  sourceFetchedAt: ts('source_fetched_at'),
  quote: varchar('quote', { length: 1000 }),
  status: varchar('status', { length: 14 }).$type<ClaimStatus>().notNull(),
  checkedBy: varchar('checked_by', { length: 4 }).$type<CheckedBy>().notNull().default('ai'),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
  deletedAt: ts('deleted_at'),
});

/** The last draft of the candidate's own AI that was not saved, and what to fix in it. */
export const pitchOwnDrafts = pgTable('pitch_own_drafts', {
  id: id(),
  pitchId: integer('pitch_id').notNull().unique(),
  draft: jsonb('draft').$type<unknown>().notNull(),
  problems: jsonb('problems').$type<unknown>().notNull(),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const writerChoices = pgTable('writer_choices', {
  id: id(),
  userId: integer('user_id').notNull().unique(),
  writer: varchar('writer', { length: 8 }).$type<Writer>().notNull(),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const pitchRecipients = pgTable('pitch_recipients', {
  id: id(),
  pitchId: integer('pitch_id').notNull(),
  type: varchar('type', { length: 16 }).$type<RecipientType>().notNull(),
  fullName: varchar('full_name', { length: 120 }),
  email: varchar('email', { length: 255 }),
  nameSource: varchar('name_source', { length: 12 }).$type<NameSource>(),
  emailSource: varchar('email_source', { length: 12 }).$type<EmailSource>(),
  emailConfidence: varchar('email_confidence', { length: 6 }).$type<'high' | 'medium' | 'low'>(),
  isEmailVerified: boolean('is_email_verified').notNull().default(false),
  foundReason: varchar('found_reason', { length: 300 }),
  emailProvenance: varchar('email_provenance', { length: 10 }).$type<AddressProvenance>(),
  foundSourceUrl: varchar('found_source_url', { length: 500 }),
  /** The candidate wants the first email to go to them. At most one on a pitch. */
  isPutFirst: boolean('is_put_first').notNull().default(false),
  approvedSlot: varchar('approved_slot', { length: 10 }).$type<ApprovedSlot>(),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
  deletedAt: ts('deleted_at'),
});

export const doNotContactEntries = pgTable('do_not_contact_entries', {
  id: id(),
  kind: varchar('kind', { length: 8 }).$type<'address' | 'domain'>().notNull(),
  value: varchar('value', { length: 255 }).notNull(),
  reason: varchar('reason', { length: 200 }).notNull(),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
  deletedAt: ts('deleted_at'),
});

/** The latest search of one department of a company, also when it found nobody. */
export const companyPeopleLookups = pgTable(
  'company_people_lookups',
  {
    id: id(),
    companyId: integer('company_id').notNull(),
    department: varchar('department', { length: 20 }).$type<FinderDepartment>().notNull(),
    result: varchar('result', { length: 8 }).$type<'found' | 'nobody'>().notNull(),
    lookedUpAt: ts('looked_up_at').notNull(),
    createdAt: ts('created_at').notNull().defaultNow(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (table) => [unique('company_people_lookups_key').on(table.companyId, table.department)],
);

/** People found at a company, shared by every candidate. Work contact details only. */
export const companyPeople = pgTable('company_people', {
  id: id(),
  companyId: integer('company_id').notNull(),
  department: varchar('department', { length: 20 }).$type<FinderDepartment>().notNull(),
  fullName: varchar('full_name', { length: 120 }).notNull(),
  position: varchar('position', { length: 120 }).notNull(),
  email: varchar('email', { length: 255 }).notNull(),
  provenance: varchar('provenance', { length: 10 }).$type<AddressProvenance>().notNull(),
  sourceUrl: varchar('source_url', { length: 500 }),
  isVerified: boolean('is_verified').notNull().default(false),
  confidence: varchar('confidence', { length: 6 }).$type<FinderConfidence>().notNull(),
  foundAt: ts('found_at').notNull(),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
  deletedAt: ts('deleted_at'),
});
