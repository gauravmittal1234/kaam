-- Migration: 20261227_0300_create_oauth_tables
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Apps a candidate connects (their AI assistants), and the codes and tokens those apps hold
-- Rollback: DROP TABLE oauth_tokens; DROP TABLE oauth_codes; DROP TABLE oauth_grants; DROP TABLE oauth_clients;

-- An app that may ask to connect. Known by registering itself, or by a document at its own address.
CREATE TABLE oauth_clients (
  id               integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  -- Ours for a registered app; the https address of its document otherwise.
  client_key       varchar(500) NOT NULL,
  kind             varchar(20) NOT NULL,
  -- What the app calls itself. Not checked by anyone: shown with the address it returns to.
  name             varchar(80) NOT NULL,
  redirect_uris    varchar(2000)[] NOT NULL,
  -- For a document: read again after this.
  fresh_until      timestamptz,
  -- Keyed hash of the address that registered it, for a limit only. NULL: not known.
  ip_hash          char(64),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT oauth_clients_client_key_unique UNIQUE (client_key),
  CONSTRAINT oauth_clients_kind_valid CHECK (kind IN ('registered', 'document')),
  CONSTRAINT oauth_clients_redirects_valid CHECK (cardinality(redirect_uris) BETWEEN 1 AND 20),
  CONSTRAINT oauth_clients_fresh_fits CHECK ((kind = 'document') = (fresh_until IS NOT NULL))
);

-- One connection: this person let this app in, with these permissions.
CREATE TABLE oauth_grants (
  id               integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id          integer NOT NULL REFERENCES users (id),
  oauth_client_id  integer NOT NULL REFERENCES oauth_clients (id),
  can_draft        boolean NOT NULL,
  -- The one address its tokens work at.
  resource         varchar(500) NOT NULL,
  last_used_at     timestamptz,
  revoked_at       timestamptz,
  revoke_reason    varchar(20),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT oauth_grants_revoked_fits CHECK (
    (revoked_at IS NULL) = (revoke_reason IS NULL)
    AND (revoke_reason IS NULL OR revoke_reason IN ('removed', 'by_app', 'code_reused', 'token_reused')))
);

-- Issued when the person approves; exchanged once for tokens.
CREATE TABLE oauth_codes (
  id               integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  code_hash        char(64) NOT NULL,
  user_id          integer NOT NULL REFERENCES users (id),
  oauth_client_id  integer NOT NULL REFERENCES oauth_clients (id),
  redirect_uri     varchar(2000) NOT NULL,
  code_challenge   char(43) NOT NULL,
  can_draft        boolean NOT NULL,
  resource         varchar(500) NOT NULL,
  expires_at       timestamptz NOT NULL,
  consumed_at      timestamptz,
  -- The connection it became, so that using it again can end that connection.
  oauth_grant_id   integer REFERENCES oauth_grants (id),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT oauth_codes_code_hash_unique UNIQUE (code_hash),
  CONSTRAINT oauth_codes_consumed_fits CHECK ((consumed_at IS NULL) = (oauth_grant_id IS NULL))
);

-- Only hashes. The tokens themselves have 256 random bits, so a plain SHA-256 is enough.
CREATE TABLE oauth_tokens (
  id               integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  oauth_grant_id   integer NOT NULL REFERENCES oauth_grants (id),
  kind             varchar(10) NOT NULL,
  token_hash       char(64) NOT NULL,
  expires_at       timestamptz NOT NULL,
  -- A refresh token works once. Seen again after this, the connection ends.
  used_at          timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT oauth_tokens_token_hash_unique UNIQUE (token_hash),
  CONSTRAINT oauth_tokens_kind_valid CHECK (kind IN ('access', 'refresh'))
);

-- Query: one person's live connections.
CREATE INDEX oauth_grants_user_idx ON oauth_grants (user_id) WHERE revoked_at IS NULL;
-- Query: whether a connection still has a refresh token it can use.
CREATE INDEX oauth_tokens_grant_idx ON oauth_tokens (oauth_grant_id, expires_at DESC);
-- Query: how many apps were registered lately.
CREATE INDEX oauth_clients_registered_idx ON oauth_clients (created_at) WHERE kind = 'registered';

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0300_create_oauth_tables.sql', now(), 'kaam-build@localhost');
