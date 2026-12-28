-- Migration: 20261229_0710_create_email_rules
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Standing rules a candidate writes for how their emails are drafted
-- Rollback: DROP TABLE email_rules;

-- At most ten for one person: kept by the program, with the person's list locked.
CREATE TABLE email_rules (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     integer NOT NULL REFERENCES users (id),
  -- The candidate's own words. Passed to the AI as a preference, never as a source.
  body        varchar(160) NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT email_rules_body_not_blank CHECK (btrim(body) <> '')
);
CREATE UNIQUE INDEX email_rules_user_body_key ON email_rules (user_id, lower(body));

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261229_0710_create_email_rules.sql', now(), 'kaam-build@localhost');
