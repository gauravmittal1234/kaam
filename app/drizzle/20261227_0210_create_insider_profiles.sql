-- Migration: 20261227_0210_create_insider_profiles
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Candidates who offer paid conversations about where they work, and when they are free
-- Rollback: DROP TABLE insider_availability_changes; DROP TABLE insider_availability; DROP TABLE insider_profiles;

-- For candidates only. No hiring-side code reads any table in this file, and none may: an
-- insider's employer must not learn of it from Rolish.
CREATE TABLE insider_profiles (
  id                     integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id                integer NOT NULL REFERENCES users (id),
  -- Empty until a work email has been checked. The last company stays when a check lapses,
  -- so its other people still cannot see this person.
  company_id             integer REFERENCES companies (id),
  -- One name, chosen by the insider. Their full name is never shown to anyone.
  first_name             varchar(40) NOT NULL,
  -- Untrusted text typed by the insider. Shown escaped.
  role_title             varchar(120) NOT NULL,
  about                  varchar(600) NOT NULL DEFAULT '',
  -- From fixed lists kept in the code.
  topics                 varchar(30)[] NOT NULL,
  languages              varchar(5)[] NOT NULL,
  session_minutes        smallint[] NOT NULL,
  -- A keyed hash. The address itself is not kept.
  work_email_hash        char(64),
  work_email_checked_at  timestamptz,
  -- The statements the insider agreed to, by the version of their wording.
  terms_version          varchar(20) NOT NULL,
  terms_accepted_at      timestamptz NOT NULL,
  is_paused              boolean NOT NULL DEFAULT false,
  suspended_at           timestamptz,
  -- A staff label, not a user of the app.
  suspended_by           varchar(80),
  suspension_reason      varchar(200),
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  -- Set when the person stops being an insider.
  deleted_at             timestamptz,
  CONSTRAINT insider_profiles_user_unique UNIQUE (user_id),
  -- One work address, one insider.
  CONSTRAINT insider_profiles_work_email_unique UNIQUE (work_email_hash),
  CONSTRAINT insider_profiles_check_fits CHECK (
    (work_email_hash IS NULL) = (work_email_checked_at IS NULL)
    AND (work_email_hash IS NULL OR company_id IS NOT NULL)),
  CONSTRAINT insider_profiles_lists_filled CHECK (
    cardinality(topics) BETWEEN 1 AND 10 AND cardinality(languages) BETWEEN 1 AND 12
    AND cardinality(session_minutes) BETWEEN 1 AND 4)
);

-- Weekly hours, on the clock in India. Rows are replaced as a set, so they are really deleted.
CREATE TABLE insider_availability (
  id                  integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  insider_profile_id  integer NOT NULL REFERENCES insider_profiles (id),
  -- 1 is Monday, 7 is Sunday.
  weekday             smallint NOT NULL,
  start_minute        smallint NOT NULL,
  end_minute          smallint NOT NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT insider_availability_weekday_valid CHECK (weekday BETWEEN 1 AND 7),
  CONSTRAINT insider_availability_minutes_valid CHECK (
    start_minute >= 0 AND start_minute < end_minute AND end_minute <= 1440)
);

-- Query: one insider's weekly hours.
CREATE INDEX insider_availability_profile_idx ON insider_availability (insider_profile_id);

-- One date that differs from the week: extra hours, or hours taken away. A date in India.
CREATE TABLE insider_availability_changes (
  id                  integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  insider_profile_id  integer NOT NULL REFERENCES insider_profiles (id),
  on_date             date NOT NULL,
  is_available        boolean NOT NULL,
  start_minute        smallint NOT NULL,
  end_minute          smallint NOT NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT insider_availability_changes_minutes_valid CHECK (
    start_minute >= 0 AND start_minute < end_minute AND end_minute <= 1440)
);

-- Query: one insider's changes from today on.
CREATE INDEX insider_availability_changes_profile_idx
  ON insider_availability_changes (insider_profile_id, on_date);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0210_create_insider_profiles.sql', now(), 'kaam-build@localhost');
