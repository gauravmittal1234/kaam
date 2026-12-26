-- Migration: 20261227_1020_backfill_team_told_at_on_offers
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Offers answered before this was recorded are taken as passed on, as they were until now
-- Rollback: UPDATE offers SET team_told_at = NULL;

UPDATE offers
SET team_told_at = answered_at, updated_at = now()
WHERE source = 'rolish' AND answered_at IS NOT NULL AND deleted_at IS NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_1020_backfill_team_told_at_on_offers.sql', now(), 'kaam-build@localhost');
