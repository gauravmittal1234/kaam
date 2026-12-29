-- Migration: 20261230_0350_create_finding_people
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Candidates choose to be found by hiring teams, whom they hide from, and who looked
-- Rollback: DROP TABLE people_views; DROP TABLE candidate_blocked_companies; DROP TABLE candidate_finding;

-- One row per candidate who ever used the switch. No row, or is_on = false: nobody finds them.
-- person_key is what a hiring team's screen calls them by. It says nothing about them, and a new
-- one is made each time the switch is turned on, so an old address leads nowhere.
CREATE TABLE candidate_finding (
  id               integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id          integer NOT NULL REFERENCES users (id),
  person_key       uuid NOT NULL DEFAULT gen_random_uuid(),
  is_on            boolean NOT NULL DEFAULT false,
  is_notice_shown  boolean NOT NULL DEFAULT false,
  turned_on_at     timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT candidate_finding_user_unique UNIQUE (user_id),
  CONSTRAINT candidate_finding_key_unique UNIQUE (person_key),
  CONSTRAINT candidate_finding_on_since CHECK (NOT is_on OR turned_on_at IS NOT NULL)
);
-- Query: SELECT ... FROM candidate_finding WHERE is_on ORDER BY turned_on_at DESC (every search)
CREATE INDEX candidate_finding_on_idx ON candidate_finding (turned_on_at DESC) WHERE is_on;

-- Companies a candidate never wants to be shown to. A name, a mail domain, or both.
CREATE TABLE candidate_blocked_companies (
  id          integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id     integer NOT NULL REFERENCES users (id),
  -- Set when the block came from an invitation: that very company, whatever it is called.
  company_id  integer REFERENCES companies (id),
  name        varchar(200) NOT NULL,
  domain      varchar(255),
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT candidate_blocked_companies_name_not_blank CHECK (length(btrim(name)) > 0)
);
-- Query: SELECT ... FROM candidate_blocked_companies WHERE user_id = $1 (and joined in every search)
CREATE UNIQUE INDEX candidate_blocked_companies_once
  ON candidate_blocked_companies (user_id, lower(name));

-- Who looked: a search (nobody in particular) or one person opened. Numbers and times only.
CREATE TABLE people_views (
  id                 integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  company_id         integer NOT NULL REFERENCES companies (id),
  viewer_user_id     integer NOT NULL REFERENCES users (id),
  role_id            integer NOT NULL REFERENCES roles (id),
  kind               varchar(10) NOT NULL,
  candidate_user_id  integer REFERENCES users (id),
  result_count       integer,
  created_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT people_views_kind_valid CHECK (kind IN ('search', 'open')),
  CONSTRAINT people_views_open_has_person CHECK ((kind = 'open') = (candidate_user_id IS NOT NULL))
);
-- Query: count the teams that opened one candidate since a day (the candidate's own page)
CREATE INDEX people_views_candidate_idx
  ON people_views (candidate_user_id, created_at DESC) WHERE candidate_user_id IS NOT NULL;
-- Query: DELETE FROM people_views WHERE viewer_user_id = $1 (account deletion); same view in the last hour
CREATE INDEX people_views_viewer_idx ON people_views (viewer_user_id, created_at DESC);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0350_create_finding_people.sql', now(), 'kaam-build@localhost');
