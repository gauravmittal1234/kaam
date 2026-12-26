-- Migration: 20261226_2240_add_platform_handling_to_group_reports
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Record what Kaam itself did about a report, apart from what the group did
-- Rollback: ALTER TABLE group_reports DROP COLUMN platform_handled_at, DROP COLUMN platform_handled_by, DROP COLUMN platform_outcome; restore the earlier resolution check

-- A group's moderators, or an author deleting their own post, close a report for the group.
-- The two-hour kinds stay in Kaam's queue until these are set.
ALTER TABLE group_reports
  ADD COLUMN platform_handled_at timestamptz,
  -- A staff label, not a user of the app.
  ADD COLUMN platform_handled_by varchar(80),
  ADD COLUMN platform_outcome    varchar(20),
  ADD CONSTRAINT group_reports_platform_fits CHECK (
    (platform_handled_at IS NULL) = (platform_outcome IS NULL)
    AND (platform_handled_at IS NULL) = (platform_handled_by IS NULL)),
  ADD CONSTRAINT group_reports_platform_outcome_valid CHECK (
    platform_outcome IS NULL
    OR platform_outcome IN ('content_removed', 'member_removed', 'group_closed', 'no_action')),
  DROP CONSTRAINT group_reports_resolution_valid,
  -- group_closed: the whole group was taken down, or its last member left.
  ADD CONSTRAINT group_reports_resolution_valid CHECK (
    resolution IS NULL
    OR resolution IN ('content_removed', 'member_removed', 'group_closed', 'no_action'));

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261226_2240_add_platform_handling_to_group_reports.sql', now(), 'kaam-build@localhost');
