-- Migration: 20261225_1901_create_candidate_profiles
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: The candidate's confirmed profile: header, experience with highlights, education, skills
-- Rollback: DROP TABLE candidate_skills; DROP TABLE education_entries; DROP TABLE experience_highlights; DROP TABLE experience_entries; DROP TABLE candidate_profiles;

-- A row exists only once the candidate has confirmed their profile.
CREATE TABLE candidate_profiles (
  id             integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id        integer NOT NULL REFERENCES users (id),
  full_name      varchar(120) NOT NULL,
  headline       varchar(200),
  location       varchar(120),
  summary        varchar(2000),
  -- The resume this profile was confirmed from. NULL when typed in by hand.
  resume_file_id integer REFERENCES resume_files (id),
  confirmed_at   timestamptz NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  deleted_at     timestamptz,
  CONSTRAINT candidate_profiles_user_id_unique UNIQUE (user_id)
);

-- On every child table:
--   origin       'resume' = read from the resume and confirmed unchanged;
--                'candidate' = typed or edited by the candidate.
--   source_quote the resume text the item was read from, when there is one.

CREATE TABLE experience_entries (
  id                   integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  candidate_profile_id integer NOT NULL REFERENCES candidate_profiles (id),
  company_name         varchar(200) NOT NULL,
  title                varchar(200) NOT NULL,
  location             varchar(120),
  start_year           smallint,
  start_month          smallint,
  end_year             smallint,
  end_month            smallint,
  is_current           boolean NOT NULL DEFAULT false,
  position             smallint NOT NULL,
  origin               varchar(20) NOT NULL,
  source_quote         varchar(600),
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  deleted_at           timestamptz,
  CONSTRAINT experience_entries_origin_valid CHECK (origin IN ('resume', 'candidate')),
  CONSTRAINT experience_entries_years_range
    CHECK (start_year BETWEEN 1950 AND 2100 AND end_year BETWEEN 1950 AND 2100),
  CONSTRAINT experience_entries_months_range
    CHECK (start_month BETWEEN 1 AND 12 AND end_month BETWEEN 1 AND 12),
  CONSTRAINT experience_entries_current_has_no_end CHECK (NOT is_current OR end_year IS NULL)
);

-- Query: load a profile's experience.
CREATE INDEX experience_entries_profile_idx
  ON experience_entries (candidate_profile_id) WHERE deleted_at IS NULL;

CREATE TABLE experience_highlights (
  id                  integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  experience_entry_id integer NOT NULL REFERENCES experience_entries (id),
  body                varchar(600) NOT NULL,
  position            smallint NOT NULL,
  origin              varchar(20) NOT NULL,
  source_quote        varchar(600),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  deleted_at          timestamptz,
  CONSTRAINT experience_highlights_origin_valid CHECK (origin IN ('resume', 'candidate'))
);

-- Query: load the highlights of a profile's experience entries.
CREATE INDEX experience_highlights_entry_idx
  ON experience_highlights (experience_entry_id) WHERE deleted_at IS NULL;

CREATE TABLE education_entries (
  id                   integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  candidate_profile_id integer NOT NULL REFERENCES candidate_profiles (id),
  institution          varchar(200) NOT NULL,
  degree               varchar(200),
  field_of_study       varchar(200),
  start_year           smallint,
  end_year             smallint,
  position             smallint NOT NULL,
  origin               varchar(20) NOT NULL,
  source_quote         varchar(600),
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  deleted_at           timestamptz,
  CONSTRAINT education_entries_origin_valid CHECK (origin IN ('resume', 'candidate')),
  CONSTRAINT education_entries_years_range
    CHECK (start_year BETWEEN 1950 AND 2100 AND end_year BETWEEN 1950 AND 2100)
);

-- Query: load a profile's education.
CREATE INDEX education_entries_profile_idx
  ON education_entries (candidate_profile_id) WHERE deleted_at IS NULL;

CREATE TABLE candidate_skills (
  id                   integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  candidate_profile_id integer NOT NULL REFERENCES candidate_profiles (id),
  name                 varchar(80) NOT NULL,
  position             smallint NOT NULL,
  origin               varchar(20) NOT NULL,
  source_quote         varchar(600),
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  deleted_at           timestamptz,
  CONSTRAINT candidate_skills_origin_valid CHECK (origin IN ('resume', 'candidate'))
);

-- One live row per skill per profile, ignoring letter case. Also serves loading a profile's skills.
CREATE UNIQUE INDEX candidate_skills_name_unique
  ON candidate_skills (candidate_profile_id, lower(name)) WHERE deleted_at IS NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261225_1901_create_candidate_profiles.sql', now(), 'kaam-build@localhost');
