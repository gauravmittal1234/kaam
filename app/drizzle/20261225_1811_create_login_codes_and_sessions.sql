-- Migration: 20261225_1811_create_login_codes_and_sessions
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Sign-in: emailed one-time codes and server sessions, both hashed at rest
-- Rollback: DROP TABLE sessions; DROP TABLE login_codes;

CREATE TABLE login_codes (
  id            integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  email         varchar(320) NOT NULL,
  -- HMAC-SHA256 of the code, hex. The code itself is never stored.
  code_hash     char(64) NOT NULL,
  -- Kind of account to create if this email has none yet.
  account_kind  varchar(20) NOT NULL,
  -- HMAC-SHA256 of the requesting address, hex. The address itself is never stored.
  ip_hash       char(64) NOT NULL,
  attempt_count smallint NOT NULL DEFAULT 0,
  expires_at    timestamptz NOT NULL,
  -- Set when the code is used, replaced by a newer one, or locked out.
  consumed_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT login_codes_email_lower CHECK (email = lower(email)),
  CONSTRAINT login_codes_account_kind_valid CHECK (account_kind IN ('candidate', 'hiring')),
  CONSTRAINT login_codes_attempt_count_range CHECK (attempt_count BETWEEN 0 AND 5)
);

-- Queries: latest live code for an email; rate limit per email and per address.
CREATE INDEX login_codes_email_created_at_idx ON login_codes (email, created_at DESC);
CREATE INDEX login_codes_ip_hash_created_at_idx ON login_codes (ip_hash, created_at DESC);

CREATE TABLE sessions (
  id         integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id    integer NOT NULL REFERENCES users (id),
  -- SHA-256 of the random session token, hex. The token lives only in the cookie.
  token_hash char(64) NOT NULL,
  expires_at timestamptz NOT NULL,
  -- Set on sign-out or when the session is replaced. Rows are never deleted.
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sessions_token_hash_unique UNIQUE (token_hash)
);

-- Query: revoke every session of a user.
CREATE INDEX sessions_user_id_idx ON sessions (user_id);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261225_1811_create_login_codes_and_sessions.sql', now(), 'kaam-build@localhost');
