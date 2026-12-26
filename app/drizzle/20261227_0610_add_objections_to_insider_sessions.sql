-- Migration: 20261227_0610_add_objections_to_insider_sessions
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Remember on the session that a person said "I was there", so it cannot settle against them
-- Rollback: ALTER TABLE insider_sessions DROP COLUMN insider_objected_at, DROP COLUMN candidate_objected_at;

-- Objections made before this exist only as open reports of kind 'absence'. They are not
-- copied: such a report cannot be closed any more until its session is settled.
ALTER TABLE insider_sessions
  -- The candidate answered "you did not come" with "I was there".
  ADD COLUMN candidate_objected_at timestamptz,
  -- The insider did.
  ADD COLUMN insider_objected_at timestamptz;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0610_add_objections_to_insider_sessions.sql', now(), 'kaam-build@localhost');
