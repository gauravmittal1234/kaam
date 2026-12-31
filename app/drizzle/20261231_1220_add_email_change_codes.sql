-- Migration: 20261231_1220_add_email_change_codes
-- Author: rolish-build
-- Database: postgres/primary
-- Purpose: A candidate can move their account to another sign-in address, with a code sent to it.
--          The code notes whose account asked, so requests are counted per account and go when
--          the account is erased.
-- Rollback: DELETE FROM login_codes WHERE purpose = 'change_email';
--           DROP INDEX login_codes_user_id_created_at_idx; ALTER TABLE login_codes DROP COLUMN user_id;
--           ALTER TABLE login_codes DROP CONSTRAINT login_codes_purpose_valid,
--             ADD CONSTRAINT login_codes_purpose_valid CHECK (purpose IN ('sign_in', 'delete_account'));

ALTER TABLE login_codes
  ADD COLUMN user_id integer REFERENCES users (id),
  DROP CONSTRAINT login_codes_purpose_valid,
  ADD CONSTRAINT login_codes_purpose_valid
    CHECK (purpose IN ('sign_in', 'delete_account', 'change_email')),
  ADD CONSTRAINT login_codes_user_for_change CHECK ((purpose = 'change_email') = (user_id IS NOT NULL));

COMMENT ON COLUMN login_codes.user_id IS 'Whose account is to move to this address. Only for change_email.';

-- Queries: how many an account asked for lately; its live code; erasing the account.
CREATE INDEX login_codes_user_id_created_at_idx ON login_codes (user_id, created_at DESC)
  WHERE user_id IS NOT NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261231_1220_add_email_change_codes.sql', now(), 'rolish-build@localhost');
