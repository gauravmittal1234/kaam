-- Migration: 20261227_2100_create_hiring_alerts
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Remember when a hiring team member was last told by email that applicants are waiting
-- Rollback: DROP TABLE hiring_alerts;

-- One row per person. It says when, never what or about whom.
CREATE TABLE hiring_alerts (
  id           integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id      integer NOT NULL REFERENCES users (id),
  notified_at  timestamptz NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT hiring_alerts_user_unique UNIQUE (user_id)
);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_2100_create_hiring_alerts.sql', now(), 'kaam-build@localhost');
