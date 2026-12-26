-- Migration: 20261227_0200_create_ledger
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: A double-entry ledger in whole paise that can only be added to
-- Rollback: DROP TABLE ledger_entries; DROP TABLE ledger_transactions; DROP FUNCTION ledger_refuse_change(); DROP FUNCTION ledger_check_balanced();

-- One event that moves money, and the key that makes recording it twice impossible.
-- Append-only, so no updated_at.
CREATE TABLE ledger_transactions (
  id               integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  idempotency_key  varchar(120) NOT NULL,
  kind             varchar(40) NOT NULL,
  -- What it is about, for example "session:123".
  reference        varchar(80) NOT NULL,
  occurred_at      timestamptz NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ledger_transactions_key_unique UNIQUE (idempotency_key)
);

-- Query: everything recorded about one session.
CREATE INDEX ledger_transactions_reference_idx ON ledger_transactions (reference, id);

-- The two or more sides of it. Positive is a debit, negative a credit.
CREATE TABLE ledger_entries (
  id                     integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  ledger_transaction_id  integer NOT NULL REFERENCES ledger_transactions (id),
  account                varchar(30) NOT NULL,
  -- Set only on accounts kept per person (what Rolish owes one insider).
  user_id                integer REFERENCES users (id),
  amount_paise           integer NOT NULL,
  created_at             timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ledger_entries_amount_not_zero CHECK (amount_paise <> 0),
  CONSTRAINT ledger_entries_account_valid CHECK (
    account IN ('gateway', 'unearned', 'revenue', 'refunds_due', 'insider_cost', 'insider_payable')),
  CONSTRAINT ledger_entries_user_fits CHECK ((account = 'insider_payable') = (user_id IS NOT NULL))
);

-- Query: the sides of one transaction (also used by the balance check below).
CREATE INDEX ledger_entries_transaction_idx ON ledger_entries (ledger_transaction_id);
-- Query: what Rolish owes one insider.
CREATE INDEX ledger_entries_user_idx ON ledger_entries (user_id) WHERE user_id IS NOT NULL;

CREATE FUNCTION ledger_refuse_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'The ledger can only be added to. Correct a mistake with a new transaction.';
END $$;

CREATE TRIGGER ledger_transactions_append_only BEFORE UPDATE OR DELETE ON ledger_transactions
  FOR EACH ROW EXECUTE FUNCTION ledger_refuse_change();
CREATE TRIGGER ledger_entries_append_only BEFORE UPDATE OR DELETE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION ledger_refuse_change();

-- Checked when the database transaction commits, once all sides are in.
CREATE FUNCTION ledger_check_balanced() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (SELECT sum(amount_paise) FROM ledger_entries
      WHERE ledger_transaction_id = NEW.ledger_transaction_id) <> 0 THEN
    RAISE EXCEPTION 'Ledger transaction % does not sum to zero.', NEW.ledger_transaction_id;
  END IF;
  RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER ledger_entries_balanced AFTER INSERT ON ledger_entries
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ledger_check_balanced();

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0200_create_ledger.sql', now(), 'kaam-build@localhost');
