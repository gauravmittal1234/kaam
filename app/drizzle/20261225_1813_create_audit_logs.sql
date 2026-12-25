-- Migration: 20261225_1813_create_audit_logs
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Append-only record of who did what
-- Rollback: DROP TABLE audit_logs;

-- Append-only: rows are never updated, so there is no updated_at.
CREATE TABLE audit_logs (
  id            integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  -- NULL when the system acted, or before the person was known (failed sign-in).
  actor_user_id integer REFERENCES users (id),
  action        varchar(100) NOT NULL,
  subject_type  varchar(60),
  subject_id    integer,
  -- Small, non-sensitive context. Never message bodies, codes or tokens.
  detail        jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- Queries: a person's history; the history of one record.
CREATE INDEX audit_logs_actor_user_id_created_at_idx ON audit_logs (actor_user_id, created_at DESC);
CREATE INDEX audit_logs_subject_idx ON audit_logs (subject_type, subject_id, created_at DESC);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261225_1813_create_audit_logs.sql', now(), 'kaam-build@localhost');
