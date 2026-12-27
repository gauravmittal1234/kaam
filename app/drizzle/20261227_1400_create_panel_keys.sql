-- Migration: 20261227_1400_create_panel_keys
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Connect a browser's side panel, and let a candidate add one person by hand
-- Rollback: DROP TABLE panel_tokens; DROP TABLE panel_pairing_failures; DROP TABLE panel_pairing_codes; DELETE FROM connections WHERE last_import_id IS NULL; ALTER TABLE connections ALTER COLUMN last_import_id SET NOT NULL;

-- One code at a time per candidate. Only a keyed hash is kept.
CREATE TABLE panel_pairing_codes (
  id          integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id     integer NOT NULL REFERENCES users (id),
  code_hash   char(64) NOT NULL,
  expires_at  timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT panel_pairing_codes_user_unique UNIQUE (user_id),
  CONSTRAINT panel_pairing_codes_hash_unique UNIQUE (code_hash)
);

-- Wrong codes, counted per network address. The address is kept only as a keyed hash.
-- Append-only, so no updated_at.
CREATE TABLE panel_pairing_failures (
  id          integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  ip_hash     char(64) NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
-- Query: wrong codes from one address in the last ten minutes.
CREATE INDEX panel_pairing_failures_ip_idx ON panel_pairing_failures (ip_hash, created_at);

-- A browser whose side panel is connected. The token itself is never stored, only its SHA-256.
-- It works on /api/panel/ and nowhere else.
CREATE TABLE panel_tokens (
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
  CONSTRAINT panel_tokens_hash_unique UNIQUE (token_hash)
);
-- Query: a candidate's connected browsers.
CREATE INDEX panel_tokens_user_idx ON panel_tokens (user_id);

-- Empty for a person the candidate added by hand, who came from no file.
ALTER TABLE connections ALTER COLUMN last_import_id DROP NOT NULL;
-- A job title the candidate typed. A later file does not replace it.
ALTER TABLE connections ADD COLUMN is_position_typed boolean NOT NULL DEFAULT false;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_1400_create_panel_keys.sql', now(), 'kaam-build@localhost');
