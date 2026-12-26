-- Migration: 20261227_0310_create_assistant_calls
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: One row for every call an assistant makes, and which drafts an assistant wrote
-- Rollback: DROP TABLE assistant_drafts; DROP TABLE assistant_calls;

-- What was asked for and which records were touched. Never any content.
CREATE TABLE assistant_calls (
  id               integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id          integer NOT NULL REFERENCES users (id),
  oauth_grant_id   integer NOT NULL REFERENCES oauth_grants (id),
  tool             varchar(60) NOT NULL,
  -- started: running, or the server stopped while it ran.
  outcome          varchar(10) NOT NULL DEFAULT 'started',
  record_type      varchar(30),
  record_ids       integer[] NOT NULL DEFAULT '{}',
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT assistant_calls_outcome_valid CHECK (
    outcome IN ('started', 'ok', 'refused', 'failed', 'limited')),
  CONSTRAINT assistant_calls_records_bounded CHECK (cardinality(record_ids) <= 50)
);

-- Query: one person's latest calls, and how many in the last minute and day.
CREATE INDEX assistant_calls_user_idx ON assistant_calls (user_id, created_at DESC);

-- The text an assistant last saved for a follow-up or reply. While the message still says
-- exactly that, the screen marks it as drafted by the assistant.
CREATE TABLE assistant_drafts (
  id                   integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  outreach_message_id  integer NOT NULL REFERENCES outreach_messages (id),
  oauth_grant_id       integer NOT NULL REFERENCES oauth_grants (id),
  body_hash            char(64) NOT NULL,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT assistant_drafts_message_unique UNIQUE (outreach_message_id)
);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0310_create_assistant_calls.sql', now(), 'kaam-build@localhost');
