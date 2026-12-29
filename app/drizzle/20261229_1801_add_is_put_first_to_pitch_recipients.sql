-- Migration: 20261229_1801_add_is_put_first_to_pitch_recipients
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: The candidate can choose who of the people on a pitch gets the first email
-- Rollback: ALTER TABLE pitch_recipients DROP COLUMN is_put_first;

-- Without it the order comes from the company's size. At most one on a pitch: setting one clears
-- the others in the same transaction.
ALTER TABLE pitch_recipients
  ADD COLUMN is_put_first boolean NOT NULL DEFAULT false;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261229_1801_add_is_put_first_to_pitch_recipients.sql', now(), 'kaam-build@localhost');
