-- Migration: 20261227_0770_backfill_engagement_on_roles
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Fill engagement for roles whose posting already states a plain employment type
-- Rollback: UPDATE roles SET engagement = NULL;

-- Only the two labels the feed readers write. A contract named in the title is picked up the
-- next time that company's board is read.
UPDATE roles
SET engagement = CASE employment_type WHEN 'Contract' THEN 'contract' ELSE 'full_time' END,
    updated_at = now()
WHERE employment_type IN ('Contract', 'Full-time') AND engagement IS NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0770_backfill_engagement_on_roles.sql', now(), 'kaam-build@localhost');
