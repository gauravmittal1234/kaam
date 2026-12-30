-- Migration: 20261230_0490_create_insider_payout_details
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Where an insider is paid: sealed, with only the last characters readable
-- Rollback: DROP TABLE insider_payout_details; ALTER TABLE insider_profiles DROP COLUMN payout_details_asked_at;

CREATE TABLE insider_payout_details (
  id          integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id     integer NOT NULL REFERENCES users (id),
  kind        varchar(10) NOT NULL,
  -- The name and the account or UPI address, sealed with TOKEN_ENCRYPTION_KEY and bound to the
  -- person. Nothing in the app shows it again.
  sealed      text NOT NULL,
  -- All that anyone is shown: the last four of an account, the last two before the @ of a UPI
  -- address.
  shown       varchar(40) NOT NULL,
  -- New details are not used for a day after this.
  changed_at  timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  -- Rows are really deleted: with the account, or when the person takes them away.
  CONSTRAINT insider_payout_details_user_unique UNIQUE (user_id),
  CONSTRAINT insider_payout_details_kind_valid CHECK (kind IN ('upi', 'bank'))
);

ALTER TABLE insider_profiles
  -- When we last asked for payout details because a payout day passed without any.
  ADD COLUMN payout_details_asked_at timestamptz;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0490_create_insider_payout_details.sql', now(), 'kaam-build@localhost');
