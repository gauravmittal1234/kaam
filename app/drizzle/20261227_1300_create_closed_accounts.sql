-- Migration: 20261227_1300_create_closed_accounts
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: People who deleted their account: what the law says to keep for 180 days, and how far the erasing is
-- Rollback: DROP TABLE closed_accounts; ALTER TABLE login_codes DROP COLUMN purpose;

CREATE TABLE closed_accounts (
  id           integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id      integer NOT NULL REFERENCES users (id),
  kind         varchar(20) NOT NULL,
  -- Registration details, kept until keep_until and then blanked. Nothing else reads them.
  email        varchar(320),
  display_name varchar(120),
  closed_at    timestamptz NOT NULL,
  keep_until   timestamptz NOT NULL,
  -- The last time everything of theirs was erased. NULL: not yet.
  erased_at    timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT closed_accounts_user_unique UNIQUE (user_id),
  CONSTRAINT closed_accounts_kept_after_closing CHECK (keep_until > closed_at)
);

-- What a one-time code is for. A code for one thing never works for another.
ALTER TABLE login_codes ADD COLUMN purpose varchar(20) NOT NULL DEFAULT 'sign_in'
  CONSTRAINT login_codes_purpose_valid CHECK (purpose IN ('sign_in', 'delete_account'));

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_1300_create_closed_accounts.sql', now(), 'kaam-build@localhost');
