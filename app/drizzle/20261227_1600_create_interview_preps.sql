-- Migration: 20261227_1600_create_interview_preps
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Interview preparation: what is publicly known about a company, and a candidate's own pack
-- Rollback: DROP TABLE interview_prep_runs; DROP TABLE interview_preps; DROP TABLE company_briefs;

-- What the web says about one company, on one day. Shared by everybody who prepares for it, so
-- it holds nothing about any candidate. A row is never changed once it is ready.
CREATE TABLE company_briefs (
  id              integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  -- The company's name in the form names are compared in, and its website: "tidewater pay|tidewater.example".
  company_key     varchar(500) NOT NULL,
  company_name    varchar(200) NOT NULL,
  website_domain  varchar(253),
  status          varchar(8) NOT NULL DEFAULT 'queued',
  -- Text from outside, and links to where each part came from.
  content         jsonb,
  sources         jsonb NOT NULL DEFAULT '[]',
  -- One of the searches did not work, so it is used again only for a few hours.
  is_partial      boolean NOT NULL DEFAULT false,
  researched_at   timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT company_briefs_status_check CHECK (status IN ('queued', 'running', 'ready', 'failed')),
  CONSTRAINT company_briefs_ready_check
    CHECK (status <> 'ready' OR (content IS NOT NULL AND researched_at IS NOT NULL))
);
-- Query: the newest brief of one company.
CREATE INDEX company_briefs_key_idx ON company_briefs (company_key, created_at DESC);
-- Query: companies researched in the last 24 hours.
CREATE INDEX company_briefs_created_idx ON company_briefs (created_at);

-- One candidate's preparation for one interview, or for one role. Only they ever see it.
CREATE TABLE interview_preps (
  id                integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id           integer NOT NULL REFERENCES users (id),
  -- The role on Rolish it is for, if there is one.
  role_id           integer REFERENCES roles (id),
  -- The interview it was started from, if there is one.
  interview_id      integer REFERENCES interviews (id),
  company_name      varchar(200) NOT NULL,
  website_domain    varchar(253),
  role_title        varchar(300) NOT NULL,
  -- The job description: from the posting, or pasted by the candidate.
  job_text          text NOT NULL DEFAULT '',
  -- What the candidate knows about the interview itself, in their words.
  about_interview   varchar(1000) NOT NULL DEFAULT '',
  status            varchar(12) NOT NULL DEFAULT 'researching',
  failure           varchar(300),
  -- The brief being waited for or written from.
  brief_id          integer NOT NULL REFERENCES company_briefs (id),
  content           jsonb,
  -- The brief `content` was written from: its numbered sources are that brief's.
  content_brief_id  integer REFERENCES company_briefs (id),
  written_at        timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  deleted_at        timestamptz,
  CONSTRAINT interview_preps_status_check
    CHECK (status IN ('researching', 'writing', 'ready', 'failed')),
  CONSTRAINT interview_preps_content_check
    CHECK ((content IS NULL) = (content_brief_id IS NULL) AND (content IS NULL) = (written_at IS NULL)),
  CONSTRAINT interview_preps_ready_check CHECK (status <> 'ready' OR content IS NOT NULL)
);
-- One pack per role, and one per interview that has no role here.
CREATE UNIQUE INDEX interview_preps_role_unique
  ON interview_preps (user_id, role_id) WHERE role_id IS NOT NULL AND deleted_at IS NULL;
CREATE UNIQUE INDEX interview_preps_interview_unique
  ON interview_preps (user_id, interview_id) WHERE interview_id IS NOT NULL AND deleted_at IS NULL;
-- Query: a candidate's packs.
CREATE INDEX interview_preps_user_idx ON interview_preps (user_id, created_at DESC);
-- Query: packs waiting for a brief.
CREATE INDEX interview_preps_brief_idx ON interview_preps (brief_id);

-- Every time a pack was asked for, for the daily limit. Append-only, so no updated_at.
CREATE TABLE interview_prep_runs (
  id          integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id     integer NOT NULL REFERENCES users (id),
  prep_id     integer NOT NULL REFERENCES interview_preps (id),
  created_at  timestamptz NOT NULL DEFAULT now()
);
-- Query: how often this person asked in the last 24 hours.
CREATE INDEX interview_prep_runs_user_idx ON interview_prep_runs (user_id, created_at);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_1600_create_interview_preps.sql', now(), 'kaam-build@localhost');
