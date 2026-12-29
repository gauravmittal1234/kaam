-- Migration: 20261230_0210_add_note_to_application_events
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: The line a hiring team may add for the candidate when it declines
-- Rollback: ALTER TABLE application_events DROP COLUMN note;

-- The candidate reads it as it was typed. NULL: nothing was added. It goes with the event when
-- the move is taken back. Only a decline has one.
ALTER TABLE application_events
  ADD COLUMN note varchar(400),
  ADD CONSTRAINT application_events_note_fits CHECK (note IS NULL OR stage = 'not_moving_forward');

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0210_add_note_to_application_events.sql', now(), 'kaam-build@localhost');
