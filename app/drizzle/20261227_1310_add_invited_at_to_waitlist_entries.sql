-- Migration: 20261227_1310_add_invited_at_to_waitlist_entries
-- Author: rolish-build
-- Database: postgres/primary
-- Purpose: Remember who on the early-access list was told that they can come in, so that nobody is told twice
-- Rollback: ALTER TABLE waitlist_entries DROP COLUMN invited_at;

ALTER TABLE waitlist_entries ADD COLUMN invited_at timestamptz;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_1310_add_invited_at_to_waitlist_entries.sql', now(), 'rolish-build@localhost');
