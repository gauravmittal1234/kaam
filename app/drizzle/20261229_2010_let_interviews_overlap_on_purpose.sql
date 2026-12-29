-- Migration: 20261229_2010_let_interviews_overlap_on_purpose
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: One person may arrange two interviews at one time when they say that somebody else takes one
-- Rollback: UPDATE interviews SET status = 'cancelled', cancelled_by = 'hiring' WHERE may_overlap AND status = 'booked'; ALTER TABLE interviews DROP CONSTRAINT interviews_organiser_free, ADD CONSTRAINT interviews_organiser_free EXCLUDE USING gist (int4range(organiser_user_id, organiser_user_id, '[]') WITH &&, tstzrange(starts_at, ends_at) WITH &&) WHERE (status = 'booked' AND source = 'rolish'), DROP COLUMN may_overlap; ALTER TABLE interview_slots DROP COLUMN may_overlap;

-- Said for each time as it is offered, and taken over by the interview when that time is accepted.
ALTER TABLE interview_slots ADD COLUMN may_overlap boolean NOT NULL DEFAULT false;

-- The candidate is still never booked twice (interviews_candidate_free).
ALTER TABLE interviews
  ADD COLUMN may_overlap boolean NOT NULL DEFAULT false,
  DROP CONSTRAINT interviews_organiser_free,
  ADD CONSTRAINT interviews_organiser_free EXCLUDE USING gist (
    int4range(organiser_user_id, organiser_user_id, '[]') WITH &&,
    tstzrange(starts_at, ends_at) WITH &&)
    WHERE (status = 'booked' AND source = 'rolish' AND NOT may_overlap);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261229_2010_let_interviews_overlap_on_purpose.sql', now(), 'kaam-build@localhost');
