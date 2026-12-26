-- Migration: 20261226_2260_create_connection_usage
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Count uploads and AI sorts for the daily limits, apart from the connections themselves
-- Rollback: DROP TABLE connection_usage;

-- One row per upload or AI sort: who and when, and nothing about any connection. It stays
-- when the candidate deletes their connections, so that deleting does not give the day's
-- limit back. Rows older than a day are removed for good the next time anyone uploads or
-- sorts. Append-only, so no updated_at.
CREATE TABLE connection_usage (
  id          integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id     integer NOT NULL REFERENCES users (id),
  kind        varchar(10) NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT connection_usage_kind_valid CHECK (kind IN ('import', 'ai_sort'))
);

-- Query: how many uploads or sorts one person made in the last 24 hours.
CREATE INDEX connection_usage_user_idx ON connection_usage (user_id, kind, created_at);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261226_2260_create_connection_usage.sql', now(), 'kaam-build@localhost');
