-- Migration: 20261227_0780_allow_engagement_preference
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Let a candidate choose full time, contract or one-off project work
-- Rollback: soft-delete rows of kind 'engagement', then restore the earlier CHECK

ALTER TABLE candidate_preference_items
  DROP CONSTRAINT candidate_preference_items_kind_valid,
  ADD CONSTRAINT candidate_preference_items_kind_valid
    CHECK (kind IN ('role_title', 'location', 'industry', 'funding_stage', 'company_size', 'engagement'));

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0780_allow_engagement_preference.sql', now(), 'kaam-build@localhost');
