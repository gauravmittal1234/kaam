-- Migration: 20261225_1900_create_resume_files
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Resumes a candidate uploaded or pasted, and the AI's unconfirmed reading of each
-- Rollback: DROP TABLE resume_files;

CREATE TABLE resume_files (
  id               integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id          integer NOT NULL REFERENCES users (id),
  source           varchar(10) NOT NULL,
  -- Keys in file storage, made by our code. Never a user-supplied file name.
  storage_key      varchar(200) NOT NULL,
  -- The resume as plain text once known: the pasted text itself, or the text read from the PDF.
  text_storage_key varchar(200),
  byte_size        integer NOT NULL,
  parse_status     varchar(20) NOT NULL DEFAULT 'queued',
  -- A short machine code for why reading failed, e.g. 'timeout'. Never resume content.
  parse_error      varchar(40),
  -- What the AI read, awaiting the candidate's check. Validated in code on every read
  -- and never queried by content. Nothing else may use it: confirmed data lives in
  -- candidate_profiles and its child tables.
  parsed_draft     jsonb,
  parsed_at        timestamptz,
  confirmed_at     timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  deleted_at       timestamptz,
  CONSTRAINT resume_files_source_valid CHECK (source IN ('pdf', 'text')),
  CONSTRAINT resume_files_parse_status_valid
    CHECK (parse_status IN ('queued', 'parsing', 'parsed', 'unreadable', 'failed')),
  CONSTRAINT resume_files_byte_size_positive CHECK (byte_size > 0)
);

-- Query: a candidate's newest resume, and how many they submitted today.
CREATE INDEX resume_files_user_id_idx ON resume_files (user_id, id DESC);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261225_1900_create_resume_files.sql', now(), 'kaam-build@localhost');
