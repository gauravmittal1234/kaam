-- Migration: 20261226_2200_create_held_companies
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Hold a new company whose name is already on Kaam until a person decides what it is
-- Rollback: DROP TABLE held_companies;

-- Written after the work email was proven, instead of adding a second company of that name.
CREATE TABLE held_companies (
  id                 integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  -- The hiring user who asked. Their address is not copied here: only its domain is needed.
  user_id            integer NOT NULL REFERENCES users (id),
  name               varchar(200) NOT NULL,
  email_domain       varchar(255) NOT NULL,
  -- The company already on Kaam under that name.
  matched_company_id integer NOT NULL REFERENCES companies (id),
  -- attached: it is that company, whose email domain this now is. created: a different
  -- company with the same name. refused: neither.
  status             varchar(20) NOT NULL DEFAULT 'waiting',
  resolved_at        timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT held_companies_status_valid
    CHECK (status IN ('waiting', 'attached', 'created', 'refused')),
  CONSTRAINT held_companies_resolved_complete
    CHECK ((status = 'waiting') = (resolved_at IS NULL))
);

-- One waiting request per person and domain. Also serves: is this person waiting?
CREATE UNIQUE INDEX held_companies_one_waiting
  ON held_companies (user_id, email_domain) WHERE status = 'waiting';

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261226_2200_create_held_companies.sql', now(), 'kaam-build@localhost');
