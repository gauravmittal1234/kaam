-- Migration: 20261227_0110_create_mailbox_connect_attempts
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Tie Google's answer to the person, the session and the browser that asked for it
-- Rollback: DROP TABLE mailbox_connect_attempts;

CREATE TABLE mailbox_connect_attempts (
  id             integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id        integer NOT NULL REFERENCES users (id),
  session_id     integer NOT NULL REFERENCES sessions (id),
  -- SHA-256 (hex) of the state value sent to Google. The value itself is not kept.
  state_hash     char(64) NOT NULL,
  -- The PKCE S256 challenge. Its verifier is only in the browser's cookie.
  code_challenge char(43) NOT NULL,
  -- A path of ours to come back to, from a short list of shapes.
  return_to      varchar(200) NOT NULL,
  expires_at     timestamptz NOT NULL,
  -- Set by the first answer that names this attempt. It is never accepted again.
  used_at        timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mailbox_connect_attempts_state_unique UNIQUE (state_hash),
  CONSTRAINT mailbox_connect_attempts_return_local CHECK (return_to ~ '^/[a-z]')
);

-- Query: how many times this person has started in the last hour.
CREATE INDEX mailbox_connect_attempts_user_idx ON mailbox_connect_attempts (user_id, created_at);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0110_create_mailbox_connect_attempts.sql', now(), 'kaam-build@localhost');
