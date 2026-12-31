-- Migration: 20261231_1430_hiring_alerts_off
-- Author: rolish-build
-- Database: postgres/primary
-- Purpose: A hiring team member can switch off the emails that say applicants or messages are waiting
-- Rollback: DELETE FROM hiring_alerts WHERE notified_at IS NULL; ALTER TABLE hiring_alerts ALTER COLUMN notified_at SET NOT NULL, DROP COLUMN is_off;

ALTER TABLE hiring_alerts
  ADD COLUMN is_off boolean NOT NULL DEFAULT false,
  -- Null: never told so far. Somebody can switch them off before the first one.
  ALTER COLUMN notified_at DROP NOT NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261231_1430_hiring_alerts_off.sql', now(), 'rolish-build@localhost');
