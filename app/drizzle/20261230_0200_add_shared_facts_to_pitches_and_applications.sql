-- Migration: 20261230_0200_add_shared_facts_to_pitches_and_applications
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: What a candidate ticked to share with a hiring team: notice period, city, open to moving
-- Rollback: ALTER TABLE applications DROP COLUMN shared_notice_days, DROP COLUMN shared_city, DROP COLUMN is_open_to_move;
--           ALTER TABLE pitches DROP COLUMN shared_notice_days, DROP COLUMN shared_city, DROP COLUMN is_open_to_move;

-- NULL, or false: the candidate did not tick it, and the hiring team reads "not shared".
-- On a pitch it is what was on the screen when Send was pressed. An application holds its own copy.
ALTER TABLE pitches
  ADD COLUMN shared_notice_days smallint CHECK (shared_notice_days BETWEEN 0 AND 365),
  ADD COLUMN shared_city varchar(80),
  ADD COLUMN is_open_to_move boolean NOT NULL DEFAULT false;
ALTER TABLE applications
  ADD COLUMN shared_notice_days smallint CHECK (shared_notice_days BETWEEN 0 AND 365),
  ADD COLUMN shared_city varchar(80),
  ADD COLUMN is_open_to_move boolean NOT NULL DEFAULT false;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0200_add_shared_facts_to_pitches_and_applications.sql', now(), 'kaam-build@localhost');
