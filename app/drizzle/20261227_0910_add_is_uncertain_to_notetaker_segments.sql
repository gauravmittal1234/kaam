-- Migration: 20261227_0910_add_is_uncertain_to_notetaker_segments
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Mark words the AI gave for a moment in which no speech was found
-- Rollback: ALTER TABLE notetaker_segments DROP COLUMN is_uncertain;

-- Shown to the candidate as "not certain" and never used for notes.
ALTER TABLE notetaker_segments ADD COLUMN is_uncertain boolean NOT NULL DEFAULT false;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0910_add_is_uncertain_to_notetaker_segments.sql', now(), 'kaam-build@localhost');
