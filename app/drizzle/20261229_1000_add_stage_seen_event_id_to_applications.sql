-- Migration: 20261229_1000_add_stage_seen_event_id_to_applications
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Know which stage of an application its candidate has already seen, so that news shows once
-- Rollback: ALTER TABLE applications DROP COLUMN stage_seen_event_id;

-- The newest application_events row the candidate has been shown. NULL: none yet.
ALTER TABLE applications ADD COLUMN stage_seen_event_id integer;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261229_1000_add_stage_seen_event_id_to_applications.sql', now(), 'kaam-build@localhost');
