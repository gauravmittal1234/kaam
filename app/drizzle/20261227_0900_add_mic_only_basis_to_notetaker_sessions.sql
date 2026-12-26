-- Migration: 20261227_0900_add_mic_only_basis_to_notetaker_sessions
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: What a "my voice only" recording rests on, as the candidate confirmed it
-- Rollback: ALTER TABLE notetaker_sessions DROP COLUMN mic_only_basis;

-- Empty when everyone was recorded, and for recordings made before this was asked.
ALTER TABLE notetaker_sessions
  ADD COLUMN mic_only_basis varchar(20),
  ADD CONSTRAINT notetaker_sessions_mic_only_basis_valid CHECK (
    mic_only_basis IS NULL
    OR (mode = 'mic_only' AND mic_only_basis IN ('headphones', 'told_participants')));

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0900_add_mic_only_basis_to_notetaker_sessions.sql', now(), 'kaam-build@localhost');
