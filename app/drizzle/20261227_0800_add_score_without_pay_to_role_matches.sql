-- Migration: 20261227_0800_add_score_without_pay_to_role_matches
-- Author: rolish-build
-- Database: postgres/primary
-- Purpose: Keep each match's score and outside mark worked out without the private minimum pay, which is all a connected assistant may be given (review 08, finding 2)
-- Rollback: ALTER TABLE role_matches DROP COLUMN score_without_pay, DROP COLUMN is_outside_without_pay;

-- They cannot be worked out from the stored score exactly, so they stay NULL until the
-- candidate's next recompute. A match without them is not shown to an assistant.
ALTER TABLE role_matches
  ADD COLUMN score_without_pay smallint,
  ADD COLUMN is_outside_without_pay boolean,
  ADD CONSTRAINT role_matches_without_pay_fits CHECK (
    (score_without_pay IS NULL) = (is_outside_without_pay IS NULL)
    AND (score_without_pay IS NULL OR score_without_pay BETWEEN 0 AND 100));

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0800_add_score_without_pay_to_role_matches.sql', now(), 'rolish-build@localhost');
