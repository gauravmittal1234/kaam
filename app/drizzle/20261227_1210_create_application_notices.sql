-- Migration: 20261227_1210_create_application_notices
-- Author: rolish-build
-- Database: postgres/primary
-- Purpose: Count the emails a candidate gets about interviews and offers, for one daily limit per application
-- Rollback: DROP TABLE application_notices;

-- One row per email: which application and when, and nothing it said. Rows older than a day
-- are removed for good the next time one is counted. Append-only, so no updated_at.
CREATE TABLE application_notices (
  id              integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  application_id  integer NOT NULL REFERENCES applications (id),
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- Query: how many were sent about one application in the last 24 hours.
CREATE INDEX application_notices_application_idx ON application_notices (application_id, created_at);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_1210_create_application_notices.sql', now(), 'rolish-build@localhost');
