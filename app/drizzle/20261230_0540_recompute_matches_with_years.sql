-- Migration: 20261230_0540_recompute_matches_with_years
-- Author: rolish-build
-- Database: postgres/primary
-- Purpose: Ask the worker to work out every candidate's matches once more, now that years of work are compared
-- Rollback: DELETE FROM jobs WHERE kind = 'matching.recompute_user' AND status = 'queued';

-- Two minutes later, so that the worker that takes them is the new one: migrations run while the
-- one before it is still at work, and it would score by the old rules.
INSERT INTO jobs (kind, payload, run_at)
SELECT 'matching.recompute_user', jsonb_build_object('userId', user_id), now() + interval '2 minutes'
  FROM candidate_match_summaries
 ORDER BY user_id;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0540_recompute_matches_with_years.sql', now(), 'rolish-build@localhost');
