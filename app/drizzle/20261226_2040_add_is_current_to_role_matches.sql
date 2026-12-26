-- Migration: 20261226_2040_add_is_current_to_role_matches
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Say on the row whether a match belongs to the candidate's latest recompute, so a recompute no longer has to rewrite every unchanged row to keep it listed (review 04, finding 17)
-- Rollback: ALTER TABLE role_matches DROP COLUMN is_current;

-- Until now a row was listed when its computed_at was not older than the candidate's
-- summary, which meant stamping every row on every recompute. computed_at now means
-- "when this match last changed".
ALTER TABLE role_matches ADD COLUMN is_current boolean NOT NULL DEFAULT true;

-- Carry the old rule over once: rows the latest recompute did not write are not current.
-- Touches only those rows.
UPDATE role_matches m
SET is_current = false
FROM candidate_match_summaries s
WHERE s.user_id = m.user_id AND m.computed_at < s.computed_at;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261226_2040_add_is_current_to_role_matches.sql', now(), 'kaam-build@localhost');
