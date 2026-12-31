-- Migration: 20261231_1110_ask_how_an_interview_went
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: What the candidate said of an interview that is over: it moved on, they wait to hear, or it was not a fit
-- Rollback: ALTER TABLE interviews DROP COLUMN outcome, DROP COLUMN outcome_at;

ALTER TABLE interviews
  -- Only the candidate sees it. NULL: not said yet, and Home asks
  ADD COLUMN outcome varchar(10),
  ADD COLUMN outcome_at timestamptz,
  ADD CONSTRAINT interviews_outcome_valid
    CHECK (outcome IS NULL OR outcome IN ('moved_on', 'waiting', 'not_a_fit')),
  ADD CONSTRAINT interviews_outcome_whole CHECK ((outcome IS NULL) = (outcome_at IS NULL));

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261231_1110_ask_how_an_interview_went.sql', now(), 'kaam-build@localhost');
