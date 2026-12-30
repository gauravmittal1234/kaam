-- Migration: 20261231_0580_remember_last_scoring
-- Author: rolish-build
-- Database: postgres/primary
-- Purpose: After a restart, score only the jobs that are new or changed since a candidate's last matching
-- Rollback: ALTER TABLE candidate_match_summaries DROP COLUMN scored_by, DROP COLUMN scored_at, DROP COLUMN all_scored_at;

ALTER TABLE candidate_match_summaries
  -- What the scores rest on: the rules, and what the candidate said. NULL: score everything.
  ADD COLUMN scored_by char(64),
  ADD COLUMN scored_at timestamptz,
  -- When every job was scored last, not only the changed ones.
  ADD COLUMN all_scored_at timestamptz;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261231_0580_remember_last_scoring.sql', now(), 'rolish-build@localhost');
