-- Migration: 20261227_1010_add_team_told_at_to_offers
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Know whether the hiring team was told of the candidate's answer
-- Rollback: ALTER TABLE offers DROP COLUMN team_told_at;

ALTER TABLE offers
  -- When the notice of the answer was handed over. NULL on an answered offer: nobody was told.
  ADD COLUMN team_told_at timestamptz,
  ADD CONSTRAINT offers_told_after_answer CHECK (team_told_at IS NULL OR answered_at IS NOT NULL);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_1010_add_team_told_at_to_offers.sql', now(), 'kaam-build@localhost');
