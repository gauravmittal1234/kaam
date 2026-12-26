-- Migration: 20261226_0910_create_pitches
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: A candidate's pitch for one role: documents with versions, checked claims, recipients, approval
-- Rollback: DROP TABLE pitch_recipients; DROP TABLE pitch_claims; DROP TABLE pitch_document_versions; DROP TABLE pitch_runs; DROP TABLE pitches;

-- One pitch per candidate per role. Belongs to the candidate: no hiring-side query reads it.
CREATE TABLE pitches (
  id                      integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id                 integer NOT NULL REFERENCES users (id),
  role_id                 integer NOT NULL REFERENCES roles (id),
  company_id              integer NOT NULL REFERENCES companies (id),
  status                  varchar(12) NOT NULL DEFAULT 'drafting',
  -- Where the background work has got to, for the progress display.
  stage                   varchar(10) NOT NULL DEFAULT 'queued',
  -- A sentence of ours for the candidate when drafting failed. Never text from outside.
  failure                 varchar(300),
  -- The re-check the candidate asked for after editing.
  check_status            varchar(8) NOT NULL DEFAULT 'idle',
  -- small: under about 50 people. mid: about 50 to 500. large: over about 500. NULL: not known,
  -- the candidate must choose. Never guessed.
  size_tier               varchar(6),
  size_tier_source        varchar(10),
  is_voice_intro_included boolean NOT NULL DEFAULT false,
  approved_at             timestamptz,
  -- SHA-256 over exactly what was approved: subject, body, attachments, recipients.
  approved_hash           char(64),
  approval_voided_at      timestamptz,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now(),
  deleted_at              timestamptz,
  CONSTRAINT pitches_status_valid
    CHECK (status IN ('drafting', 'needs_review', 'approved', 'failed')),
  CONSTRAINT pitches_stage_valid
    CHECK (stage IN ('queued', 'research', 'writing', 'checking', 'done')),
  CONSTRAINT pitches_check_status_valid CHECK (check_status IN ('idle', 'running', 'failed')),
  CONSTRAINT pitches_size_tier_valid CHECK (size_tier IN ('small', 'mid', 'large')),
  CONSTRAINT pitches_size_tier_source_valid CHECK (size_tier_source IN ('company', 'candidate')),
  CONSTRAINT pitches_size_tier_complete CHECK ((size_tier IS NULL) = (size_tier_source IS NULL)),
  -- Approved means: a time and a hash, both present. Anything else has neither.
  CONSTRAINT pitches_approval_complete CHECK (
    (status = 'approved') = (approved_at IS NOT NULL) AND
    (approved_at IS NULL) = (approved_hash IS NULL)
  )
);

-- One live pitch per candidate per role. Also serves "this candidate's pitches".
CREATE UNIQUE INDEX pitches_user_role_unique
  ON pitches (user_id, role_id)
  WHERE deleted_at IS NULL;

-- Each time the AI is asked to draft or re-check. Counted for the daily limits.
CREATE TABLE pitch_runs (
  id          integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  pitch_id    integer NOT NULL REFERENCES pitches (id),
  user_id     integer NOT NULL REFERENCES users (id),
  kind        varchar(10) NOT NULL,
  status      varchar(8) NOT NULL DEFAULT 'queued',
  finished_at timestamptz,
  -- The kind of failure in our words. Never model output.
  error       varchar(300),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pitch_runs_kind_valid CHECK (kind IN ('generate', 'recheck')),
  CONSTRAINT pitch_runs_status_valid CHECK (status IN ('queued', 'running', 'done', 'failed'))
);

-- Query: how many runs of a kind a candidate started in the last 24 hours.
CREATE INDEX pitch_runs_user_kind_idx ON pitch_runs (user_id, kind, created_at);

-- Every saved text of every document. A row's text never changes: an edit is a new row.
CREATE TABLE pitch_document_versions (
  id                    integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  pitch_id              integer NOT NULL REFERENCES pitches (id),
  kind                  varchar(10) NOT NULL,
  version_no            smallint NOT NULL,
  author                varchar(10) NOT NULL,
  restored_from_version smallint,
  -- Email subject or case-study title. The resume has none.
  title                 varchar(200),
  -- Untrusted text (AI output or the candidate's own). Shown escaped.
  body                  text NOT NULL,
  -- Sentences of this text that no check has covered: a list of strings, written and read
  -- whole through one Zod schema (modules/pitch/types.ts) and never queried into.
  unchecked_sentences   jsonb NOT NULL DEFAULT '[]',
  checked_at            timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pitch_document_versions_unique UNIQUE (pitch_id, kind, version_no),
  CONSTRAINT pitch_document_versions_kind_valid CHECK (kind IN ('email', 'case_study', 'resume')),
  CONSTRAINT pitch_document_versions_author_valid CHECK (author IN ('ai', 'candidate')),
  CONSTRAINT pitch_document_versions_no_range CHECK (version_no >= 1)
);

-- A factual statement found in a sentence, the evidence quoted for it, and the verdict.
CREATE TABLE pitch_claims (
  id                  integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  pitch_id            integer NOT NULL REFERENCES pitches (id),
  document_version_id integer NOT NULL REFERENCES pitch_document_versions (id),
  sentence            text NOT NULL,
  claim               varchar(600) NOT NULL,
  -- NULL when the claim names no source we hold.
  source_kind         varchar(14),
  source_label        varchar(200),
  source_url          varchar(500),
  source_fetched_at   timestamptz,
  quote               varchar(1000),
  status              varchar(14) NOT NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  -- Set when a re-check replaces this claim.
  deleted_at          timestamptz,
  CONSTRAINT pitch_claims_source_kind_valid
    CHECK (source_kind IN ('profile', 'job_post', 'company_facts', 'web_page')),
  CONSTRAINT pitch_claims_status_valid
    CHECK (status IN ('supported', 'not_supported', 'no_evidence')),
  -- "Supported" always has a source and a quote behind it.
  CONSTRAINT pitch_claims_supported_has_evidence
    CHECK (status <> 'supported' OR (source_kind IS NOT NULL AND quote IS NOT NULL)),
  CONSTRAINT pitch_claims_url_https CHECK (source_url LIKE 'https://%')
);

-- Query: the live claims of one document version.
CREATE INDEX pitch_claims_version_idx ON pitch_claims (document_version_id) WHERE deleted_at IS NULL;

-- Who a pitch would go to. Never an invented name or address: each says where it came from.
CREATE TABLE pitch_recipients (
  id                integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  pitch_id          integer NOT NULL REFERENCES pitches (id),
  type              varchar(16) NOT NULL,
  full_name         varchar(120),
  email             varchar(255),
  name_source       varchar(12),
  email_source      varchar(12),
  -- Only for an address from the email finder.
  email_confidence  varchar(6),
  is_email_verified boolean NOT NULL DEFAULT false,
  -- Set at approval: where this recipient sits in the approved plan. Cleared when voided.
  approved_slot     varchar(10),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  deleted_at        timestamptz,
  CONSTRAINT pitch_recipients_type_valid
    CHECK (type IN ('hiring_manager', 'recruiter', 'founder', 'careers_inbox')),
  CONSTRAINT pitch_recipients_name_source_valid
    CHECK (name_source IN ('job_post', 'candidate')),
  CONSTRAINT pitch_recipients_email_source_valid
    CHECK (email_source IN ('job_post', 'company_site', 'candidate', 'finder')),
  CONSTRAINT pitch_recipients_confidence_valid
    CHECK (email_confidence IN ('high', 'medium', 'low')),
  CONSTRAINT pitch_recipients_slot_valid CHECK (approved_slot IN ('to', 'cc', 'follow_up')),
  CONSTRAINT pitch_recipients_name_sourced CHECK ((full_name IS NULL) = (name_source IS NULL)),
  CONSTRAINT pitch_recipients_email_sourced CHECK ((email IS NULL) = (email_source IS NULL)),
  CONSTRAINT pitch_recipients_something CHECK (full_name IS NOT NULL OR email IS NOT NULL),
  CONSTRAINT pitch_recipients_email_lower CHECK (email = lower(email)),
  -- A careers inbox is never typed in or looked up: only the company's own pages name it.
  CONSTRAINT pitch_recipients_inbox_source
    CHECK (type <> 'careers_inbox' OR email_source IN ('job_post', 'company_site'))
);

-- One live recipient of each type per pitch.
CREATE UNIQUE INDEX pitch_recipients_type_unique
  ON pitch_recipients (pitch_id, type)
  WHERE deleted_at IS NULL;

-- Query: has this address had a new pitch approved for it this week, across all candidates.
CREATE INDEX pitch_recipients_email_idx
  ON pitch_recipients (email)
  WHERE deleted_at IS NULL AND approved_slot IS NOT NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261226_0910_create_pitches.sql', now(), 'kaam-build@localhost');
