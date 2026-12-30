-- Migration: 20261230_0404_create_vouches
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: A hiring team vouches for somebody it said no to; the candidate decides whether it shows
-- Rollback: DROP TABLE vouches

CREATE TABLE vouches (
  id                 integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  application_id     integer NOT NULL REFERENCES applications (id),
  company_id         integer NOT NULL REFERENCES companies (id),
  candidate_user_id  integer NOT NULL REFERENCES users (id),
  -- NULL once that person deleted their account: the team vouched, not they alone.
  author_user_id     integer REFERENCES users (id),
  -- Words a person typed. Shown as text only. Empty once the candidate removed it.
  line               varchar(200) NOT NULL,
  -- From the list in src/modules/growth/vouch-rules.ts.
  saw                text[] NOT NULL,
  -- The team ticked that its name may be said.
  may_name_company   boolean NOT NULL DEFAULT false,
  -- waiting: the candidate has not decided. removed: gone for good, so it is not asked again.
  status             varchar(10) NOT NULL DEFAULT 'waiting',
  decided_at         timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT vouches_application_unique UNIQUE (application_id),
  CONSTRAINT vouches_status_valid CHECK (status IN ('waiting', 'shown', 'hidden', 'removed')),
  CONSTRAINT vouches_decided_fits CHECK ((status = 'waiting') = (decided_at IS NULL))
);
-- Query: the vouches of one candidate, also those that show
CREATE INDEX vouches_candidate_idx ON vouches (candidate_user_id, status);
-- Query: how many one company wrote in the last day
CREATE INDEX vouches_company_idx ON vouches (company_id, created_at DESC);
CREATE INDEX vouches_author_idx ON vouches (author_user_id) WHERE author_user_id IS NOT NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0404_create_vouches.sql', now(), 'kaam-build@localhost');
