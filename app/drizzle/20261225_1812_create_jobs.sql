-- Migration: 20261225_1812_create_jobs
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Background work queue polled by the worker
-- Rollback: DROP TABLE jobs;

CREATE TABLE jobs (
  id            integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  kind          varchar(100) NOT NULL,
  -- Shape depends on the kind and is validated by its handler; never queried by content.
  payload       jsonb NOT NULL DEFAULT '{}'::jsonb,
  status        varchar(20) NOT NULL DEFAULT 'queued',
  attempt_count smallint NOT NULL DEFAULT 0,
  max_attempts  smallint NOT NULL DEFAULT 5,
  run_at        timestamptz NOT NULL DEFAULT now(),
  locked_at     timestamptz,
  locked_by     varchar(100),
  last_error    varchar(2000),
  finished_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT jobs_status_valid CHECK (status IN ('queued', 'running', 'done', 'dead')),
  CONSTRAINT jobs_max_attempts_positive CHECK (max_attempts >= 1),
  CONSTRAINT jobs_attempt_count_range CHECK (attempt_count >= 0)
);

-- Query: the worker's claim (next due job that is queued, or running with a stale lock).
CREATE INDEX jobs_claim_idx ON jobs (run_at, id) WHERE status IN ('queued', 'running');

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261225_1812_create_jobs.sql', now(), 'kaam-build@localhost');
