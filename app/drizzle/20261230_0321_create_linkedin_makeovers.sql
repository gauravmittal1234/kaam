-- Migration: 20261230_0321_create_linkedin_makeovers
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: The texts a candidate prepares for their LinkedIn profile, and what they have ticked off
-- Rollback: DROP TABLE linkedin_makeovers;

-- One row per person. Rolish never reads or writes LinkedIn: this is only what they copy from.
-- Erased with the account.
CREATE TABLE linkedin_makeovers (
  id           integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id      integer NOT NULL REFERENCES users (id),
  -- What they chose, edited, pasted and ticked. Its shape is checked in code on every read.
  choices      jsonb NOT NULL DEFAULT '{}',
  -- The last answer of the AI, after our own checks. NULL: never asked.
  written      jsonb,
  -- The day in India of the last question to the AI and how many were asked on it: a daily limit.
  asked_on     date,
  asked_count  integer NOT NULL DEFAULT 0 CONSTRAINT linkedin_makeovers_asked_count_check CHECK (asked_count >= 0),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT linkedin_makeovers_user_id_key UNIQUE (user_id)
);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0321_create_linkedin_makeovers.sql', now(), 'kaam-build@localhost');
