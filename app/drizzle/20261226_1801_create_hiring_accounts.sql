-- Migration: 20261226_1801_create_hiring_accounts
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: A hiring user's profile and the one-time codes that check a work email
-- Rollback: DROP TABLE work_email_codes; DROP TABLE hiring_profiles;

-- One per hiring user. Which company they act for stays on users (company_id,
-- is_work_email_verified): that pair is the single source for the access guard.
CREATE TABLE hiring_profiles (
  id                     integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id                integer NOT NULL REFERENCES users (id),
  job_title              varchar(120) NOT NULL,
  -- The address whose check passed, and when. NULL until then and after leaving.
  work_email             varchar(320),
  work_email_verified_at timestamptz,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT hiring_profiles_user_unique UNIQUE (user_id),
  CONSTRAINT hiring_profiles_work_email_lower CHECK (work_email = lower(work_email)),
  CONSTRAINT hiring_profiles_verified_complete
    CHECK ((work_email IS NULL) = (work_email_verified_at IS NULL))
);

-- One address proves one person at a time.
CREATE UNIQUE INDEX hiring_profiles_work_email_unique
  ON hiring_profiles (work_email) WHERE work_email IS NOT NULL;

-- A code emailed to a work address. Same protections as sign-in codes: only a keyed
-- hash is stored, it expires, wrong guesses are counted, requests are capped.
CREATE TABLE work_email_codes (
  id               integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id          integer NOT NULL REFERENCES users (id),
  email            varchar(320) NOT NULL,
  -- The company the address matched when the code was asked for; or, when there was
  -- none, the name the user gave for a new one. Exactly one of the two.
  company_id       integer REFERENCES companies (id),
  new_company_name varchar(200),
  code_hash        char(64) NOT NULL,
  ip_hash          char(64),
  attempt_count    smallint NOT NULL DEFAULT 0,
  expires_at       timestamptz NOT NULL,
  consumed_at      timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT work_email_codes_email_lower CHECK (email = lower(email)),
  CONSTRAINT work_email_codes_one_target
    CHECK ((company_id IS NULL) <> (new_company_name IS NULL)),
  CONSTRAINT work_email_codes_attempts_range CHECK (attempt_count >= 0)
);

-- Query: a user's live code, and their requests and wrong guesses in a window.
CREATE INDEX work_email_codes_user_idx ON work_email_codes (user_id, created_at);
-- Query: how many codes one address has been sent in a window, across users.
CREATE INDEX work_email_codes_email_idx ON work_email_codes (email, created_at);
-- Query: how many codes one network address asked for in a window.
CREATE INDEX work_email_codes_ip_idx ON work_email_codes (ip_hash, created_at)
  WHERE ip_hash IS NOT NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261226_1801_create_hiring_accounts.sql', now(), 'kaam-build@localhost');
