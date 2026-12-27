-- Migration: 20261227_1110_hold_companies_with_withdrawn_reviews
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Only a reviewed company could be given applications, so one that has some and is not reviewed had its review taken back
-- Rollback: UPDATE companies SET held_at = NULL, hold_reason = NULL, held_by = NULL WHERE held_by = 'migration';

UPDATE companies c
SET held_at = now(), hold_reason = 'review_withdrawn', held_by = 'migration', updated_at = now()
WHERE c.created_by_user_id IS NOT NULL AND c.reviewed_at IS NULL AND c.deleted_at IS NULL
  AND EXISTS (SELECT 1 FROM applications a WHERE a.company_id = c.id);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_1110_hold_companies_with_withdrawn_reviews.sql', now(), 'kaam-build@localhost');
