-- Migration: 20261225_1810_create_companies_and_users
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Accounts: companies and the two kinds of user (candidate, hiring member)
-- Rollback: DROP TABLE users; DROP TABLE companies;

CREATE TABLE companies (
  id           integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  name         varchar(200) NOT NULL,
  -- Domain used later for the work-email check, e.g. 'example.test'.
  email_domain varchar(255),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  deleted_at   timestamptz,
  CONSTRAINT companies_email_domain_lower CHECK (email_domain = lower(email_domain))
);

CREATE TABLE users (
  id                     integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  -- 320 is the longest valid address. Always stored lower-case.
  email                  varchar(320) NOT NULL,
  display_name           varchar(120),
  kind                   varchar(20) NOT NULL,
  -- Set only for hiring members. NULL until the member's company is known.
  company_id             integer REFERENCES companies (id),
  -- "Verified" means the work-email check passed, nothing else.
  is_work_email_verified boolean NOT NULL DEFAULT false,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  deleted_at             timestamptz,
  CONSTRAINT users_email_unique UNIQUE (email),
  CONSTRAINT users_email_lower CHECK (email = lower(email)),
  CONSTRAINT users_kind_valid CHECK (kind IN ('candidate', 'hiring')),
  CONSTRAINT users_company_only_for_hiring CHECK (kind = 'hiring' OR company_id IS NULL),
  CONSTRAINT users_verified_only_for_hiring CHECK (kind = 'hiring' OR NOT is_work_email_verified)
);

-- Query: list the members of a company (hiring side).
CREATE INDEX users_company_id_idx ON users (company_id) WHERE company_id IS NOT NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261225_1810_create_companies_and_users.sql', now(), 'kaam-build@localhost');
