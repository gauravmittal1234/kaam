-- Migration: 20261227_0801_recompute_matches_without_pay
-- Author: rolish-build
-- Database: postgres/primary
-- Purpose: Ask the worker to work out every candidate's matches once more, which fills the columns added in 20261227_0800
-- Rollback: DELETE FROM jobs WHERE kind = 'matching.recompute_user' AND status = 'queued';

INSERT INTO jobs (kind, payload)
SELECT 'matching.recompute_user', jsonb_build_object('userId', user_id)
  FROM candidate_match_summaries
 ORDER BY user_id;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0801_recompute_matches_without_pay.sql', now(), 'rolish-build@localhost');
