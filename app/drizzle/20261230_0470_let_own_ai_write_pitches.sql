-- Migration: 20261230_0470_let_own_ai_write_pitches
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: A pitch can be written by the candidate's own AI instead of by Rolish
-- Rollback: DROP TABLE pitch_own_drafts, writer_choices;
--           DELETE of rows with the new values, then put back the old CHECKs of pitches,
--           pitch_runs and pitch_document_versions; ALTER TABLE pitches DROP COLUMN writer,
--           DROP COLUMN own_pages; ALTER TABLE pitch_claims DROP COLUMN checked_by;

-- writer: who writes this pitch. While their own AI is waited for the pitch stays 'drafting'
-- at the stage 'waiting'.
-- own_pages: pages their AI says it read, with the link and its quote. Outside text that Rolish
-- never read itself: shown as such, and never evidence.
ALTER TABLE pitches
  ADD COLUMN writer varchar(8) NOT NULL DEFAULT 'rolish',
  ADD COLUMN own_pages jsonb,
  ADD CONSTRAINT pitches_writer_valid CHECK (writer IN ('rolish', 'own_ai'));

ALTER TABLE pitches DROP CONSTRAINT pitches_stage_valid;
ALTER TABLE pitches ADD CONSTRAINT pitches_stage_valid
  CHECK (stage IN ('queued', 'research', 'waiting', 'writing', 'checking', 'done'));

-- prepare: the company's site was read for their AI, with no AI call. own_save: one try to save.
ALTER TABLE pitch_runs DROP CONSTRAINT pitch_runs_kind_valid;
ALTER TABLE pitch_runs ADD CONSTRAINT pitch_runs_kind_valid
  CHECK (kind IN ('generate', 'recheck', 'prepare', 'own_save'));

ALTER TABLE pitch_document_versions DROP CONSTRAINT pitch_document_versions_author_valid;
ALTER TABLE pitch_document_versions ADD CONSTRAINT pitch_document_versions_author_valid
  CHECK (author IN ('ai', 'candidate', 'own_ai'));

-- 'rule': the quote was found and compared by code. No second reader judged the meaning.
ALTER TABLE pitch_claims
  ADD COLUMN checked_by varchar(4) NOT NULL DEFAULT 'ai',
  ADD CONSTRAINT pitch_claims_checked_by_valid CHECK (checked_by IN ('ai', 'rule'));

-- The last draft of their AI that could not be saved, and what to fix in it. Gone once saved.
CREATE TABLE pitch_own_drafts (
  id         integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  pitch_id   integer NOT NULL REFERENCES pitches (id),
  draft      jsonb NOT NULL,
  problems   jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_pitch_own_drafts_pitch_id UNIQUE (pitch_id)
);

-- Who writes this person's drafts from now on. No row: Rolish.
CREATE TABLE writer_choices (
  id         integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id    integer NOT NULL REFERENCES users (id),
  writer     varchar(8) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_writer_choices_user_id UNIQUE (user_id),
  CONSTRAINT writer_choices_writer_valid CHECK (writer IN ('rolish', 'own_ai'))
);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0470_let_own_ai_write_pitches.sql', now(), 'kaam-build@localhost');
