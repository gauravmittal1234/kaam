-- Migration: 20261226_1400_add_sent_at_to_pitches
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Record when a pitch's first email went out; a sent pitch can no longer be edited
-- Rollback: ALTER TABLE pitches DROP CONSTRAINT pitches_sent_while_approved; ALTER TABLE pitches DROP COLUMN sent_at;

-- Adding a nullable column with no default does not rewrite the table.
ALTER TABLE pitches ADD COLUMN sent_at timestamptz;

-- Only an approved pitch is ever sent, and it stays approved afterwards.
ALTER TABLE pitches
  ADD CONSTRAINT pitches_sent_while_approved CHECK (sent_at IS NULL OR status = 'approved');

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261226_1400_add_sent_at_to_pitches.sql', now(), 'kaam-build@localhost');
