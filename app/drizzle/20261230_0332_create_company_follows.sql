-- Migration: 20261230_0332_create_company_follows
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Companies a candidate follows, to hear about their new jobs
-- Rollback: DROP TABLE company_follows;

-- Private to the candidate: no company is ever told. Deleted outright on unfollowing.
CREATE TABLE company_follows (
  user_id    integer NOT NULL REFERENCES users (id),
  company_id integer NOT NULL REFERENCES companies (id),
  -- Jobs first seen after this are new to them.
  seen_at    timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, company_id)
);
-- Checking the reference when a company goes.
CREATE INDEX company_follows_company_idx ON company_follows (company_id);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0332_create_company_follows.sql', now(), 'kaam-build@localhost');
