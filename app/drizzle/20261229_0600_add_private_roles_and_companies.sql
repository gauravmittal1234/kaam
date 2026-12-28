-- Migration: 20261229_0600_add_private_roles_and_companies
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Let a candidate add a job of their own, and write to a company that has posted none
-- Rollback: DROP TABLE job_read_usage; ALTER TABLE pitches DROP COLUMN is_direct; then, once no row has an owner, ALTER TABLE roles DROP COLUMN owner_user_id (drops its checks), restore roles_provider_valid and roles_apply_url_https from 20261226_0201 and 20261226_1800; ALTER TABLE companies DROP COLUMN is_private;

-- A company only one candidate named. It has an owner and no review, so every rule that asks
-- "has Rolish reviewed it" already leaves it out.
ALTER TABLE companies
  ADD COLUMN is_private boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT companies_private_is_unreviewed CHECK (
    NOT is_private OR (created_by_user_id IS NOT NULL AND reviewed_at IS NULL
      AND board_provider IS NULL AND email_domain IS NULL));
CREATE INDEX companies_private_owner ON companies (created_by_user_id) WHERE is_private;

-- 'added': a posting the candidate pasted. 'direct': writing to a company with no posting;
-- the title is the work they would do. Both are seen by their owner alone.
ALTER TABLE roles DROP CONSTRAINT roles_provider_valid;
ALTER TABLE roles DROP CONSTRAINT roles_apply_url_https;
ALTER TABLE roles
  ADD COLUMN owner_user_id integer REFERENCES users (id),
  ADD CONSTRAINT roles_provider_valid
    CHECK (provider IN ('greenhouse', 'lever', 'ashby', 'manual', 'kaam', 'added', 'direct')),
  ADD CONSTRAINT roles_apply_url_https
    CHECK (apply_url LIKE 'https://%' OR (apply_url = '' AND owner_user_id IS NOT NULL)),
  ADD CONSTRAINT roles_owner_matches_provider
    CHECK ((owner_user_id IS NOT NULL) = (provider IN ('added', 'direct'))),
  -- Matching never reads a role marked 'elsewhere', in this version or the one before it.
  ADD CONSTRAINT roles_owned_is_never_matched
    CHECK (owner_user_id IS NULL OR india_fit = 'elsewhere');
CREATE INDEX roles_owner ON roles (owner_user_id) WHERE owner_user_id IS NOT NULL;

-- Set when the pitch starts and never changed: it answers no posting.
ALTER TABLE pitches ADD COLUMN is_direct boolean NOT NULL DEFAULT false;

-- One row for each link or text read for a candidate, for the daily limit. Kept a day.
CREATE TABLE job_read_usage (
  id integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX job_read_usage_user ON job_read_usage (user_id, created_at);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261229_0600_add_private_roles_and_companies.sql', now(), 'kaam-build@localhost');
