-- Migration: 20261230_0422_create_payment_problems
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Payments that a person has to look at: money taken with nothing given for it, refunds
--   that did not go, and money we pay out that did not go (nothing writes that last kind yet)
-- Rollback: DROP TABLE payment_problems;

CREATE TABLE payment_problems (
  id            integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  kind          varchar(20) NOT NULL,
  -- What was paid for, as in the ledger: "pass:1004", "session:12". It names nobody.
  reference     varchar(80) NOT NULL,
  -- What the payment service answered: a status and a code, never its words about a person.
  detail        varchar(200) NOT NULL,
  tries         integer NOT NULL DEFAULT 1,
  first_seen_at timestamptz NOT NULL,
  last_seen_at  timestamptz NOT NULL,
  settled_at    timestamptz,
  -- "staff:3", or "system" when it came right by itself.
  settled_by    varchar(60),
  settled_how   varchar(20),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payment_problems_kind_valid CHECK (
    kind IN ('paid_no_pass', 'refund_failed', 'payout_failed')),
  CONSTRAINT payment_problems_how_valid CHECK (
    settled_how IN ('by_itself', 'tried_again', 'sent_by_hand', 'nothing_owed')),
  CONSTRAINT payment_problems_settled_complete CHECK (
    (settled_at IS NULL) = (settled_by IS NULL) AND (settled_at IS NULL) = (settled_how IS NULL))
);

-- One open problem of a kind for each payment: seen again, it is the same one.
CREATE UNIQUE INDEX payment_problems_open_unique ON payment_problems (kind, reference)
  WHERE settled_at IS NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0422_create_payment_problems.sql', now(), 'kaam-build@localhost');
