-- Migration: 20261230_0453_create_notetaker_marks
-- Author: rolish-build
-- Database: postgres/primary
-- Purpose: What a candidate types during or after an interview, with the moment it was typed
-- Rollback: DROP TABLE notetaker_marks;

-- In the candidate's own words. Never sent to an AI. Goes with its recording.
CREATE TABLE notetaker_marks (
  id                    integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  notetaker_session_id  integer NOT NULL REFERENCES notetaker_sessions (id) ON DELETE CASCADE,
  -- Made in the browser, so that sending twice keeps one.
  client_mark_id        uuid NOT NULL,
  -- From the start of the recording. Empty for one written afterwards.
  at_ms                 integer,
  text                  varchar(1000) NOT NULL,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notetaker_marks_client_unique UNIQUE (notetaker_session_id, client_mark_id),
  CONSTRAINT notetaker_marks_time_valid CHECK (at_ms IS NULL OR at_ms >= 0),
  CONSTRAINT notetaker_marks_text_valid CHECK (text <> '')
);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0453_create_notetaker_marks.sql', now(), 'rolish-build@localhost');
