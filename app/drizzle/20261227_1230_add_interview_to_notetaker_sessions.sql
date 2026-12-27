-- Migration: 20261227_1230_add_interview_to_notetaker_sessions
-- Author: rolish-build
-- Database: postgres/primary
-- Purpose: Link a recording to a booked interview that has no pitch on Rolish
-- Rollback: ALTER TABLE notetaker_sessions DROP COLUMN interview_id;

-- A recording has a pitch, or a booked interview without one, or neither ("not linked").
ALTER TABLE notetaker_sessions
  ADD COLUMN interview_id integer REFERENCES interviews (id),
  ADD CONSTRAINT notetaker_sessions_one_link CHECK (pitch_id IS NULL OR interview_id IS NULL);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_1230_add_interview_to_notetaker_sessions.sql', now(), 'rolish-build@localhost');
