-- Migration: 20261227_1910_create_company_people
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Work contact details of people at companies, found once and shared by every candidate
-- Rollback: DROP TABLE company_people; DROP TABLE company_people_lookups;

-- The latest search of one department of one company, also when it found nobody.
CREATE TABLE company_people_lookups (
  id           integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  company_id   integer NOT NULL REFERENCES companies (id),
  department   varchar(20) NOT NULL,
  result       varchar(8) NOT NULL,
  looked_up_at timestamptz NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT company_people_lookups_key UNIQUE (company_id, department),
  CONSTRAINT company_people_lookups_result_valid CHECK (result IN ('found', 'nobody'))
);

-- Work details only: never a phone number, a social profile or anything private. Rows are
-- deleted after 90 days unless a pitch uses them, and at once when the person asks.
CREATE TABLE company_people (
  id          integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  company_id  integer NOT NULL REFERENCES companies (id),
  -- The department that was searched, in the finder's words.
  department  varchar(20) NOT NULL,
  full_name   varchar(120) NOT NULL,
  position    varchar(120) NOT NULL,
  email       varchar(255) NOT NULL,
  -- web: seen on a public page. worked_out: from how the company writes its addresses.
  provenance  varchar(10) NOT NULL,
  source_url  varchar(500),
  is_verified boolean NOT NULL DEFAULT false,
  confidence  varchar(6) NOT NULL,
  found_at    timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz,
  CONSTRAINT company_people_provenance_valid CHECK (provenance IN ('web', 'worked_out')),
  CONSTRAINT company_people_confidence_valid CHECK (confidence IN ('high', 'medium', 'low')),
  CONSTRAINT company_people_email_lower CHECK (email = lower(email)),
  CONSTRAINT company_people_url_web CHECK (source_url ~ '^https?://')
);

-- One live row for each address at a company. Also serves the look-up by company.
CREATE UNIQUE INDEX company_people_email_unique
  ON company_people (company_id, email)
  WHERE deleted_at IS NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_2210_create_company_people.sql', now(), 'kaam-build@localhost');
