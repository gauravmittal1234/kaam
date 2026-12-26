-- Migration: 20261227_0710_add_replies_opened_at_to_applications
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Let a candidate write in a thread once the hiring team proposed an interview or made an offer
-- Rollback: ALTER TABLE applications DROP COLUMN replies_opened_at;

-- NULL: the candidate can write only after the hiring team has written, as before.
ALTER TABLE applications ADD COLUMN replies_opened_at timestamptz;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0710_add_replies_opened_at_to_applications.sql', now(), 'kaam-build@localhost');
