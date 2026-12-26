-- Migration: 20261226_0202_create_role_sync_runs
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: History of each attempt to read a company's job board, with counts and errors
-- Rollback: DROP TABLE role_sync_runs;

CREATE TABLE role_sync_runs (
  id             integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  company_id     integer NOT NULL REFERENCES companies (id),
  status         varchar(20) NOT NULL DEFAULT 'running',
  started_at     timestamptz NOT NULL DEFAULT now(),
  finished_at    timestamptz,
  fetched_count  integer NOT NULL DEFAULT 0,
  -- Postings in the response that could not be read.
  skipped_count  integer NOT NULL DEFAULT 0,
  new_count      integer NOT NULL DEFAULT 0,
  updated_count  integer NOT NULL DEFAULT 0,
  closed_count   integer NOT NULL DEFAULT 0,
  reopened_count integer NOT NULL DEFAULT 0,
  -- What kind of failure, never a response body.
  error          varchar(500),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT role_sync_runs_status_valid CHECK (status IN ('running', 'succeeded', 'failed')),
  CONSTRAINT role_sync_runs_finished CHECK ((status = 'running') = (finished_at IS NULL)),
  CONSTRAINT role_sync_runs_error_only_failed CHECK (error IS NULL OR status = 'failed')
);

-- Query: a company's latest runs; and "has any sync ever succeeded".
CREATE INDEX role_sync_runs_company_idx ON role_sync_runs (company_id, id DESC);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261226_0202_create_role_sync_runs.sql', now(), 'kaam-build@localhost');
