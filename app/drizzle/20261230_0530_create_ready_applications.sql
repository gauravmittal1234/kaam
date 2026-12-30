-- Migration: 20261230_0530_create_ready_applications
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Jobs made ready to apply for, the answers forms ask for, the job sites a person uses, and what those sites' own emails brought
-- Rollback: DROP TABLE site_mail_seen; DROP TABLE site_receipts; DROP TABLE job_finds; DROP TABLE job_sites; DROP TABLE apply_settings; DROP TABLE ready_applications; ALTER TABLE candidate_private_pay DROP COLUMN expected_pay_inr;

-- What the person tells a form they expect. Not the least they would accept, which stays private.
ALTER TABLE candidate_private_pay
  ADD COLUMN expected_pay_inr integer,
  ADD CONSTRAINT candidate_private_pay_expected_range
    CHECK (expected_pay_inr IS NULL OR expected_pay_inr BETWEEN 0 AND 1000000000);

-- One job made ready: the resume for it and the words that go with it. The person sends it themself.
CREATE TABLE ready_applications (
  id          integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id     integer NOT NULL REFERENCES users (id),
  role_id     integer NOT NULL REFERENCES roles (id) ON DELETE CASCADE,
  -- The resume as it was made for this job, and what was put in other words
  resume      jsonb NOT NULL,
  -- A fingerprint of the profile it was made from, to say when it is old
  source_key  char(64) NOT NULL,
  -- 'ai': lines were reworded and checked. 'own': the person's own words, put in order by rules.
  made_by     varchar(3) NOT NULL,
  why         varchar(1200) NOT NULL DEFAULT '',
  note        varchar(3000) NOT NULL DEFAULT '',
  -- When they opened the job's page from here
  opened_at   timestamptz,
  made_at     timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ready_applications_user_role_unique UNIQUE (user_id, role_id),
  CONSTRAINT ready_applications_made_by_valid CHECK (made_by IN ('ai', 'own'))
);
-- The foreign key
CREATE INDEX ready_applications_role_id_idx ON ready_applications (role_id);

-- One row a person: answers no other screen asks for, today's count of AI writing, and the inbox switch.
CREATE TABLE apply_settings (
  id              integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id         integer NOT NULL REFERENCES users (id),
  work_permission varchar(200) NOT NULL DEFAULT '',
  relocation      varchar(200) NOT NULL DEFAULT '',
  asked_on        date,
  asked_count     integer NOT NULL DEFAULT 0,
  -- When they allowed Rolish to look for job sites' emails in their Gmail. NULL: not allowed.
  mail_on_at      timestamptz,
  mail_read_at    timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT apply_settings_user_unique UNIQUE (user_id)
);
-- Query: whose inbox is to be looked at next
CREATE INDEX apply_settings_mail_idx ON apply_settings (mail_read_at) WHERE mail_on_at IS NOT NULL;

-- The job sites a person says they use. Never a password or a session: a name and, if they like, a link.
CREATE TABLE job_sites (
  id          integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id     integer NOT NULL REFERENCES users (id),
  -- A key of modules/apply/sites.ts, or the domain of a site not named there
  site        varchar(100) NOT NULL,
  profile_url varchar(400),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT job_sites_user_site_unique UNIQUE (user_id, site)
);

-- A job that a site's own email named. Of the email nothing else is kept.
CREATE TABLE job_finds (
  id         integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id    integer NOT NULL REFERENCES users (id),
  role_id    integer NOT NULL REFERENCES roles (id) ON DELETE CASCADE,
  site       varchar(100) NOT NULL,
  url        varchar(1000),
  found_at   timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT job_finds_user_role_site_unique UNIQUE (user_id, role_id, site)
);
-- Query: how many a person's emails brought today, and which are old
CREATE INDEX job_finds_user_found_idx ON job_finds (user_id, found_at);
-- The foreign key
CREATE INDEX job_finds_role_id_idx ON job_finds (role_id);

-- "We received your application": what moved a job to Applied, so that it can be taken back.
CREATE TABLE site_receipts (
  id         integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id    integer NOT NULL REFERENCES users (id),
  role_id    integer NOT NULL REFERENCES roles (id) ON DELETE CASCADE,
  site       varchar(100) NOT NULL,
  received_on date NOT NULL,
  -- The person has seen it, or has taken it back
  closed_at  timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT site_receipts_user_role_unique UNIQUE (user_id, role_id)
);
-- The foreign key
CREATE INDEX site_receipts_role_id_idx ON site_receipts (role_id);

-- Emails already looked at, by a fingerprint of Gmail's own id: never the id, a sender or a word.
CREATE TABLE site_mail_seen (
  id         integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id    integer NOT NULL REFERENCES users (id),
  mail_key   char(64) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT site_mail_seen_once UNIQUE (user_id, mail_key)
);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0530_create_ready_applications.sql', now(), 'kaam-build@localhost');
