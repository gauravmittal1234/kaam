-- Migration: 20261228_0800_add_are_sources_shown_to_pitch_outreach
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Show where facts were read on a pitch page only if its sender was told so before Send
-- Rollback: ALTER TABLE pitch_outreach DROP COLUMN are_sources_shown;

-- Additive. False for every page already there: its sender approved a page without them.
ALTER TABLE pitch_outreach ADD COLUMN are_sources_shown boolean NOT NULL DEFAULT false;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261228_0800_add_are_sources_shown_to_pitch_outreach.sql', now(), 'kaam-build@localhost');
