-- Migration: 20261227_0740_create_offers
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Offers a hiring team records for an application, and ones a candidate typed in
-- Rollback: DROP TABLE offers;

CREATE TABLE offers (
  id                 integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  -- 'rolish': made by a hiring team here. 'outside': the candidate's own record, which
  -- no hiring user can read.
  source             varchar(10) NOT NULL,
  candidate_user_id  integer NOT NULL REFERENCES users (id),
  application_id     integer REFERENCES applications (id),
  company_id         integer REFERENCES companies (id),
  made_by_user_id    integer REFERENCES users (id),
  pitch_id           integer REFERENCES pitches (id),
  company_name       varchar(200) NOT NULL,
  role_title         varchar(300) NOT NULL,
  -- Terms of an offer made here never change: new terms are a new row, and this one is
  -- 'replaced', so what someone accepted is what they read.
  status             varchar(10) NOT NULL DEFAULT 'open',
  engagement         varchar(10) NOT NULL,
  -- Whole rupees, before tax. By the year for full-time work.
  fixed_yearly       integer,
  variable_yearly    integer,
  joining_bonus      integer,
  -- As the company describes it. Rolish never values it.
  esop_text          varchar(1000) NOT NULL DEFAULT '',
  -- Contract and project work: an amount for each month or day, or for the whole project.
  rate               integer,
  rate_period        varchar(10),
  length_months      smallint,
  start_date         date,
  -- The last day it can be accepted, in India.
  answer_by          date,
  note               varchar(2000) NOT NULL DEFAULT '',
  answered_at        timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  deleted_at         timestamptz,
  CONSTRAINT offers_source_valid CHECK (
    (source = 'rolish' AND application_id IS NOT NULL AND company_id IS NOT NULL
       AND made_by_user_id IS NOT NULL AND pitch_id IS NOT NULL AND deleted_at IS NULL)
    OR (source = 'outside' AND application_id IS NULL AND company_id IS NULL
       AND made_by_user_id IS NULL AND status = 'open')),
  CONSTRAINT offers_status_valid CHECK (
    status IN ('open', 'accepted', 'declined', 'withdrawn', 'replaced')
    AND (status IN ('accepted', 'declined')) = (answered_at IS NOT NULL)),
  CONSTRAINT offers_terms_fit CHECK (
    (engagement = 'full_time' AND fixed_yearly IS NOT NULL
       AND rate IS NULL AND rate_period IS NULL AND length_months IS NULL)
    OR (engagement IN ('contract', 'project') AND rate IS NOT NULL AND rate_period IS NOT NULL
       AND fixed_yearly IS NULL AND variable_yearly IS NULL AND joining_bonus IS NULL)),
  CONSTRAINT offers_rate_period_valid CHECK (
    rate_period IS NULL OR rate_period IN ('month', 'day')
    OR (rate_period = 'project' AND engagement = 'project')),
  CONSTRAINT offers_amounts_valid CHECK (
    (fixed_yearly IS NULL OR fixed_yearly BETWEEN 1 AND 1000000000)
    AND (variable_yearly IS NULL OR variable_yearly BETWEEN 0 AND 1000000000)
    AND (joining_bonus IS NULL OR joining_bonus BETWEEN 0 AND 1000000000)
    AND (rate IS NULL OR rate BETWEEN 1 AND 1000000000)),
  CONSTRAINT offers_length_valid CHECK (
    (length_months IS NULL AND engagement <> 'contract') OR length_months BETWEEN 1 AND 60)
);

-- One open or accepted offer for an application at a time.
CREATE UNIQUE INDEX offers_one_live_idx ON offers (application_id)
  WHERE status IN ('open', 'accepted');
-- Query: the offers of one application, for the hiring team.
CREATE INDEX offers_application_idx ON offers (application_id) WHERE application_id IS NOT NULL;
-- Query: one candidate's offers.
CREATE INDEX offers_candidate_idx ON offers (candidate_user_id) WHERE deleted_at IS NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0740_create_offers.sql', now(), 'kaam-build@localhost');
