-- Migration: 20261227_1000_keep_given_up_time_on_interviews
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Remember the booked time that was given up, so a calendar entry for it can be cancelled
-- Rollback: ALTER TABLE interviews DROP COLUMN given_up_ends_at, DROP COLUMN given_up_starts_at;

ALTER TABLE interviews
  -- The last time that was booked and no longer stands. NULL: none, or a newer one is booked.
  ADD COLUMN given_up_starts_at timestamptz,
  ADD COLUMN given_up_ends_at timestamptz,
  ADD CONSTRAINT interviews_given_up_fits CHECK (
    (given_up_starts_at IS NULL) = (given_up_ends_at IS NULL)
    AND (given_up_starts_at IS NULL OR given_up_ends_at > given_up_starts_at));

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_1000_keep_given_up_time_on_interviews.sql', now(), 'kaam-build@localhost');
