-- Migration: 20261226_2000_add_last_checked_at_to_pitch_outreach
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Let the recurring look for replies take sent pitches in turn (review 04, finding 1)
-- Rollback: DROP INDEX pitch_outreach_check_order_idx; ALTER TABLE pitch_outreach DROP COLUMN last_checked_at;

-- When a look for replies was last queued for this pitch. NULL: never.
-- Adding a nullable column with no default does not rewrite the table.
ALTER TABLE pitch_outreach ADD COLUMN last_checked_at timestamptz;

-- Query: the open pitches checked longest ago (the recurring look takes them in that order).
CREATE INDEX pitch_outreach_check_order_idx
  ON pitch_outreach (last_checked_at NULLS FIRST, id)
  WHERE page_published_at IS NOT NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261226_2000_add_last_checked_at_to_pitch_outreach.sql', now(), 'kaam-build@localhost');
