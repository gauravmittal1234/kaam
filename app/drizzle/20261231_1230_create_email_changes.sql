-- Migration: 20261231_1230_create_email_changes
-- Author: rolish-build
-- Database: postgres/primary
-- Purpose: The way back after a change of the sign-in email. The address before gets a link, valid
--          for seven days, that puts the account back. Kept here is only the hash of its token.
--          A row goes when its days are over, or with the account.
-- Rollback: DROP TABLE email_changes;

CREATE TABLE email_changes (
  id         integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id    integer NOT NULL REFERENCES users (id),
  from_email varchar(320) NOT NULL,
  token_hash char(64) NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT email_changes_token_hash_unique UNIQUE (token_hash)
);

COMMENT ON TABLE email_changes IS 'Each change of a sign-in email that can still be taken back, the first of a chain included.';
COMMENT ON COLUMN email_changes.from_email IS 'The address before this change. The link went there and puts it back.';
COMMENT ON COLUMN email_changes.used_at IS 'When this link was used, or when one of an earlier change was, which ends the later ones.';

-- Queries: the open ways back of an account; erasing the account.
CREATE INDEX email_changes_user_id_idx ON email_changes (user_id, id);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261231_1230_create_email_changes.sql', now(), 'rolish-build@localhost');
