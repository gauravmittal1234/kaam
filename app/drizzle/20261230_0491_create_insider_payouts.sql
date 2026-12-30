-- Migration: 20261230_0491_create_insider_payouts
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Money sent to insiders each week, and the ledger account it passes through
-- Rollback: DROP TABLE dev_payouts; DROP TABLE insider_payouts; ALTER TABLE insider_sessions DROP COLUMN is_live; restore ledger_entries_account_valid without payouts_due (only while no entry uses it);

CREATE TABLE insider_payouts (
  id            integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id       integer NOT NULL REFERENCES users (id),
  amount_paise  integer NOT NULL,
  status        varchar(15) NOT NULL DEFAULT 'sending',
  -- Where it goes, as it was when the payout was made: asked again, it is the same payout. Sealed,
  -- and emptied as soon as the bank has answered.
  sealed        text,
  kind          varchar(10) NOT NULL,
  shown         varchar(40) NOT NULL,
  -- Real money. A test payout never takes from what real sessions earned.
  is_live       boolean NOT NULL,
  -- The payout service's own number for it.
  payout_id     varchar(120),
  sent_at       timestamptz,
  failed_at     timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT insider_payouts_amount_positive CHECK (amount_paise > 0),
  CONSTRAINT insider_payouts_kind_valid CHECK (kind IN ('upi', 'bank')),
  CONSTRAINT insider_payouts_status_valid CHECK (
    status IN ('sending', 'sent', 'failed', 'sent_by_hand')),
  CONSTRAINT insider_payouts_sealed_fits CHECK (status = 'sending' OR sealed IS NULL),
  CONSTRAINT insider_payouts_sent_fits CHECK (
    status NOT IN ('sent', 'sent_by_hand') OR sent_at IS NOT NULL),
  CONSTRAINT insider_payouts_failed_fits CHECK (status <> 'failed' OR failed_at IS NOT NULL)
);

-- One at a time for each person, whatever the code does.
CREATE UNIQUE INDEX insider_payouts_one_sending ON insider_payouts (user_id)
  WHERE status = 'sending';
-- Query: one person's payouts, newest first.
CREATE INDEX insider_payouts_user_idx ON insider_payouts (user_id, id DESC);

-- What the stand-in payout service "sent". No money is ever involved. Append-only.
CREATE TABLE dev_payouts (
  id            integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  reference     varchar(120) NOT NULL,
  amount_paise  integer NOT NULL,
  is_refused    boolean NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dev_payouts_reference_unique UNIQUE (reference),
  CONSTRAINT dev_payouts_amount_positive CHECK (amount_paise > 0)
);

ALTER TABLE insider_sessions
  -- Paid with real money. Everything before this was a test.
  ADD COLUMN is_live boolean NOT NULL DEFAULT false;

-- Money on its way to an insider: taken off what is owed, and not yet known to have left.
ALTER TABLE ledger_entries DROP CONSTRAINT ledger_entries_account_valid;
ALTER TABLE ledger_entries ADD CONSTRAINT ledger_entries_account_valid CHECK (
  account IN ('gateway', 'unearned', 'revenue', 'refunds_due', 'insider_cost', 'insider_payable',
    'payouts_due'));

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0491_create_insider_payouts.sql', now(), 'kaam-build@localhost');
