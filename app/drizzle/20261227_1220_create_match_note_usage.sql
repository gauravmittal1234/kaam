-- Migration: 20261227_1220_create_match_note_usage
-- Author: rolish-build
-- Database: postgres/primary
-- Purpose: Count the AI notes asked for on each candidate's matches, for a daily limit per person
-- Rollback: DROP TABLE match_note_usage;

-- One row per question to the AI, written before it is asked: who and when, and nothing about
-- the match. A person's rows older than a day are removed for good the next time one is
-- counted for them. Append-only, so no updated_at.
CREATE TABLE match_note_usage (
  id          integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id     integer NOT NULL REFERENCES users (id),
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Query: how many notes were asked for one person in the last 24 hours.
CREATE INDEX match_note_usage_user_idx ON match_note_usage (user_id, created_at);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_1220_create_match_note_usage.sql', now(), 'rolish-build@localhost');
