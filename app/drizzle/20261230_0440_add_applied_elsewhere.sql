-- Migration: 20261230_0440_add_applied_elsewhere
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: An application made on a job site with no pitch written in Rolish, so the tracker and the funnel are complete
-- Rollback: Manual: DELETE the pitches with status 'applied', put the two earlier CHECKs back, then
--   ALTER TABLE pitches DROP COLUMN applied_on, DROP COLUMN applied_site;

ALTER TABLE pitches
  DROP CONSTRAINT pitches_status_valid,
  DROP CONSTRAINT pitches_self_sent_via_valid,
  -- The day the candidate says they applied on another site, and its name. Kept when a pitch is written later.
  ADD COLUMN applied_on date,
  ADD COLUMN applied_site varchar(60),
  ADD CONSTRAINT pitches_status_valid
    CHECK (status IN ('drafting', 'needs_review', 'approved', 'failed', 'applied')),
  ADD CONSTRAINT pitches_self_sent_via_valid CHECK (
    self_sent_via IN ('company_page', 'linkedin', 'whatsapp', 'own_email', 'other', 'job_site')),
  -- An application without a pitch is one they made themself, on a known day.
  ADD CONSTRAINT pitches_applied_complete CHECK (
    status <> 'applied' OR (self_sent_on IS NOT NULL AND applied_on IS NOT NULL)),
  ADD CONSTRAINT pitches_applied_site_has_day CHECK (applied_site IS NULL OR applied_on IS NOT NULL);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0440_add_applied_elsewhere.sql', now(), 'kaam-build@localhost');
