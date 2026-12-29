-- Migration: 20261230_0400_create_pitch_arrivals
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Who came to Rolish from a pitch sent to their company, so that they land on that pitch
-- Rollback: DROP TABLE pitch_arrivals

-- One row for each hiring person who signed in from the page of a pitch. It opens nothing: the
-- pitch is shown on top only while their checked work email is at the company it was sent to.
CREATE TABLE pitch_arrivals (
  id              integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  -- NULL once that person deleted their account: only the count is kept.
  user_id         integer REFERENCES users (id),
  -- NULL once the candidate deleted theirs.
  pitch_id        integer REFERENCES pitches (id),
  company_id      integer NOT NULL REFERENCES companies (id),
  arrived_at      timestamptz NOT NULL,
  -- Their work email at that company was checked after they came. NULL: not yet, or it was before.
  joined_at       timestamptz,
  -- Nobody from the company had been checked before them.
  is_first_there  boolean NOT NULL DEFAULT false,
  -- They put the pitch away from the top of the page.
  closed_at       timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pitch_arrivals_first_joined CHECK (NOT is_first_there OR joined_at IS NOT NULL)
);
-- Query: the pitch one person came with, newest first; and one row for each person and pitch
CREATE UNIQUE INDEX pitch_arrivals_once ON pitch_arrivals (user_id, pitch_id);
-- Query: DELETE or blank by pitch (account deletion of the candidate)
CREATE INDEX pitch_arrivals_pitch_idx ON pitch_arrivals (pitch_id);
-- Query: arrivals still waiting for the work-email check
CREATE INDEX pitch_arrivals_open_idx ON pitch_arrivals (arrived_at) WHERE joined_at IS NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0400_create_pitch_arrivals.sql', now(), 'kaam-build@localhost');
