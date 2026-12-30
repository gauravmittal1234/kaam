-- Migration: 20261230_0451_add_corrections_to_notetaker_segments
-- Author: rolish-build
-- Database: postgres/primary
-- Purpose: Let a candidate put a word right and say who spoke
-- Rollback: ALTER TABLE notetaker_segments DROP COLUMN side, DROP COLUMN speaker_name,
--           DROP COLUMN is_corrected;

ALTER TABLE notetaker_segments
  -- Set by the candidate only. Empty: the track says which side it was.
  ADD COLUMN side varchar(6),
  ADD COLUMN speaker_name varchar(80),
  ADD COLUMN is_corrected boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT notetaker_segments_side_valid CHECK (side IS NULL OR side IN ('you', 'others'));

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0451_add_corrections_to_notetaker_segments.sql', now(), 'rolish-build@localhost');
