-- Migration: 20261230_0452_add_kinds_to_notetaker_points
-- Author: rolish-build
-- Database: postgres/primary
-- Purpose: Notes on pay, process, what went well and what to prepare, with a day where one was said
-- Rollback: DELETE FROM notetaker_points WHERE kind IN ('pay', 'process', 'went_well', 'prepare');
--           ALTER TABLE notetaker_points DROP COLUMN due_on, DROP CONSTRAINT notetaker_points_kind_valid,
--           ADD CONSTRAINT notetaker_points_kind_valid CHECK (kind IN
--             ('question', 'answer', 'role', 'team', 'next_step', 'follow_up', 'practice'));

ALTER TABLE notetaker_points
  -- Worked out from the words of the quote and the day of the interview. Never by the AI.
  ADD COLUMN due_on date,
  DROP CONSTRAINT notetaker_points_kind_valid,
  ADD CONSTRAINT notetaker_points_kind_valid CHECK (
    kind IN ('question', 'answer', 'role', 'team', 'pay', 'process', 'next_step', 'follow_up',
             'went_well', 'prepare', 'practice'));

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0452_add_kinds_to_notetaker_points.sql', now(), 'rolish-build@localhost');
