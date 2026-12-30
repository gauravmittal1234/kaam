-- Migration: 20261230_0441_create_job_sources
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Where a candidate found a job they saved, how its post says to apply, and the people they put on it
-- Rollback: DROP TABLE panel_usage; DROP TABLE job_people; DROP TABLE job_sources;

CREATE TABLE job_sources (
  id           integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id      integer NOT NULL REFERENCES users (id),
  role_id      integer NOT NULL REFERENCES roles (id) ON DELETE CASCADE,
  -- "Naukri", "LinkedIn", or the address of the site for one without a known name
  site         varchar(60) NOT NULL,
  -- The page or the hiring post it was saved from
  url          varchar(1000),
  is_post      boolean NOT NULL DEFAULT false,
  -- How the post says to apply, in its own words
  how_to_apply varchar(600),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT job_sources_user_role_unique UNIQUE (user_id, role_id)
);
-- The foreign key: a role is deleted with its owner's account
CREATE INDEX job_sources_role_id_idx ON job_sources (role_id);

-- People a candidate put on a job: who hires for it, or who may put in a word. Never shown to anybody else.
CREATE TABLE job_people (
  id           integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id      integer NOT NULL REFERENCES users (id),
  role_id      integer NOT NULL REFERENCES roles (id) ON DELETE CASCADE,
  relation     varchar(14) NOT NULL,
  full_name    varchar(120) NOT NULL,
  title        varchar(200),
  company      varchar(200),
  profile_url  varchar(400),
  email        varchar(255),
  -- 'job_post': the address stands in the post they saved. 'candidate': they typed it.
  email_source varchar(9),
  note         varchar(500),
  -- When the candidate wants to be reminded of this person, and when they said it is done
  remind_on    date,
  done_at      timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  deleted_at   timestamptz,
  CONSTRAINT job_people_relation_valid
    CHECK (relation IN ('hiring_manager', 'recruiter', 'founder', 'word_in')),
  CONSTRAINT job_people_email_source_valid CHECK (email_source IN ('job_post', 'candidate')),
  CONSTRAINT job_people_email_complete CHECK ((email IS NULL) = (email_source IS NULL))
);
-- Query: the people on one job of one candidate
CREATE INDEX job_people_user_role_idx ON job_people (user_id, role_id) WHERE deleted_at IS NULL;
-- Query: whose day has come, for one candidate
CREATE INDEX job_people_user_remind_idx ON job_people (user_id, remind_on)
  WHERE deleted_at IS NULL AND done_at IS NULL AND remind_on IS NOT NULL;
-- The foreign key
CREATE INDEX job_people_role_id_idx ON job_people (role_id);

-- How often a candidate's connected browsers asked, by the hour. Only the limit reads it.
CREATE TABLE panel_usage (
  id      integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users (id),
  hour    timestamptz NOT NULL,
  asks    integer NOT NULL DEFAULT 1,
  CONSTRAINT panel_usage_user_hour_unique UNIQUE (user_id, hour)
);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0441_create_job_sources.sql', now(), 'kaam-build@localhost');
