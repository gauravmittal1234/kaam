-- Migration: 20261227_0400_create_notetaker_pairing
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Pairing codes, browser tokens and use counts for the interview notetaker
-- Rollback: DROP TABLE notetaker_usage; DROP TABLE notetaker_tokens; DROP TABLE notetaker_pairing_failures; DROP TABLE notetaker_pairing_codes;

-- One code at a time per candidate. Only a keyed hash is kept.
CREATE TABLE notetaker_pairing_codes (
  id          integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id     integer NOT NULL REFERENCES users (id),
  code_hash   char(64) NOT NULL,
  expires_at  timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notetaker_pairing_codes_user_unique UNIQUE (user_id),
  CONSTRAINT notetaker_pairing_codes_hash_unique UNIQUE (code_hash)
);

-- Wrong codes, counted per network address. The address is kept only as a keyed hash.
CREATE TABLE notetaker_pairing_failures (
  id          integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  ip_hash     char(64) NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
-- Query: wrong codes from one address in the last ten minutes.
CREATE INDEX notetaker_pairing_failures_ip_idx ON notetaker_pairing_failures (ip_hash, created_at);

-- A paired browser. The token itself is never stored, only its SHA-256.
CREATE TABLE notetaker_tokens (
  id            integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id       integer NOT NULL REFERENCES users (id),
  token_hash    char(64) NOT NULL,
  -- From the browser: untrusted text.
  device_label  varchar(60) NOT NULL,
  expires_at    timestamptz NOT NULL,
  last_used_at  timestamptz,
  revoked_at    timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notetaker_tokens_hash_unique UNIQUE (token_hash)
);
-- Query: a candidate's paired browsers.
CREATE INDEX notetaker_tokens_user_idx ON notetaker_tokens (user_id);

-- What a candidate has used, for the limits. Outlives a deleted recording on purpose, so
-- that deleting does not give the use back. Holds no content.
CREATE TABLE notetaker_usage (
  id          integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id     integer NOT NULL REFERENCES users (id),
  kind        varchar(20) NOT NULL,
  -- Seconds of audio for 'audio', otherwise 1.
  amount      integer NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notetaker_usage_kind_valid CHECK (kind IN ('session', 'audio', 'summary', 'code')),
  CONSTRAINT notetaker_usage_amount_valid CHECK (amount > 0)
);
-- Query: one candidate's use of one kind since a time.
CREATE INDEX notetaker_usage_user_idx ON notetaker_usage (user_id, kind, created_at);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0400_create_notetaker_pairing.sql', now(), 'kaam-build@localhost');
