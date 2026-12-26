-- Migration: 20261226_2250_add_member_to_group_takedowns
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Record when Kaam removes a member from a group
-- Rollback: Delete the member rows, drop member_user_id and restore the two earlier checks

ALTER TABLE group_takedowns
  ADD COLUMN member_user_id integer REFERENCES users (id),
  DROP CONSTRAINT group_takedowns_target_kind_valid,
  DROP CONSTRAINT group_takedowns_target_fits,
  ADD CONSTRAINT group_takedowns_target_kind_valid CHECK (
    target_kind IN ('post', 'comment', 'group', 'member')),
  ADD CONSTRAINT group_takedowns_target_fits CHECK (
    (target_kind = 'member') = (member_user_id IS NOT NULL)
    AND ((target_kind = 'post' AND post_id IS NOT NULL AND comment_id IS NULL)
      OR (target_kind = 'comment' AND comment_id IS NOT NULL AND post_id IS NULL)
      OR (target_kind IN ('group', 'member') AND post_id IS NULL AND comment_id IS NULL)));

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261226_2250_add_member_to_group_takedowns.sql', now(), 'kaam-build@localhost');
