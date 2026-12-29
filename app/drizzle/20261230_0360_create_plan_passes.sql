-- Migration: 20261230_0360_create_plan_passes
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Passes bought by candidates and hiring teams, and what is used of the monthly limits
-- Rollback: DROP TABLE plan_uses; DROP TABLE plan_passes;

-- One row for each purchase, from the moment somebody goes to pay. It ends by itself: nothing here
-- can charge anybody again. Money moved, so a row outlives the account; it names nobody.
CREATE TABLE plan_passes (
  id                  integer GENERATED ALWAYS AS IDENTITY (START WITH 1000) PRIMARY KEY,
  -- Who paid.
  user_id             integer NOT NULL REFERENCES users (id),
  -- Set for a hiring team's pass: it belongs to the company, not to the person.
  company_id          integer REFERENCES companies (id),
  -- What was sold, copied from src/modules/plans/plans.ts: later changes there never reach it.
  plan                varchar(40) NOT NULL,
  days                integer NOT NULL,
  price_paise         integer NOT NULL,
  -- How much of each thing it adds: {"pitch": 15}.
  extras              jsonb NOT NULL,
  -- False for a test purchase: it must not count once payments are real.
  is_live             boolean NOT NULL,
  -- started: went to pay. active: paid (also after its last day). returned: paid too late, and
  -- given back whole. refunded: ended by staff with money back. closed: never paid.
  status              varchar(20) NOT NULL DEFAULT 'started',
  payment_started_at  timestamptz NOT NULL,
  payment_looked_at   timestamptz,
  charge_id           varchar(64),
  paid_at             timestamptz,
  starts_at           timestamptz,
  ends_at             timestamptz,
  reminded_at         timestamptz,
  -- When its price became earned in the ledger.
  earned_at           timestamptz,
  refund_asked_at     timestamptz,
  refund_answered_at  timestamptz,
  refund_paise        integer,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT plan_passes_charge_unique UNIQUE (charge_id, is_live),
  CONSTRAINT plan_passes_status_valid CHECK (
    status IN ('started', 'active', 'returned', 'refunded', 'closed')),
  CONSTRAINT plan_passes_price_positive CHECK (price_paise > 0),
  CONSTRAINT plan_passes_days_positive CHECK (days > 0),
  CONSTRAINT plan_passes_refund_fits CHECK (refund_paise BETWEEN 0 AND price_paise),
  CONSTRAINT plan_passes_paid_fits CHECK ((status IN ('started', 'closed')) = (charge_id IS NULL)),
  CONSTRAINT plan_passes_times_fit CHECK (
    (status IN ('active', 'refunded')) = (starts_at IS NOT NULL AND ends_at IS NOT NULL))
);

-- Query: the passes of one person, and of one company.
CREATE INDEX plan_passes_user_idx ON plan_passes (user_id, id) WHERE company_id IS NULL;
CREATE INDEX plan_passes_company_idx ON plan_passes (company_id, id) WHERE company_id IS NOT NULL;
-- Query: every minute, payments to look for, reminders and passes that have ended.
CREATE INDEX plan_passes_open_idx ON plan_passes (status, ends_at)
  WHERE status = 'started' OR (status = 'active' AND earned_at IS NULL);

-- One row for each thing used against a monthly limit or a pass, written with the thing itself.
CREATE TABLE plan_uses (
  id          integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  -- Exactly one of the two: a candidate's own, or the company's (which names no person).
  user_id     integer REFERENCES users (id),
  company_id  integer REFERENCES companies (id),
  feature     varchar(40) NOT NULL,
  -- What it was used for, "pitch:12". The same thing is never counted twice.
  reference   varchar(80) NOT NULL,
  -- Taken from this pass. NULL: from what is free that month.
  pass_id     integer REFERENCES plan_passes (id),
  used_at     timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT plan_uses_one_owner CHECK ((user_id IS NULL) <> (company_id IS NULL))
);

-- Also the query: what one owner used of each thing.
CREATE UNIQUE INDEX plan_uses_user_unique ON plan_uses (user_id, feature, reference)
  WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX plan_uses_company_unique ON plan_uses (company_id, feature, reference)
  WHERE company_id IS NOT NULL;
-- Query: how much of a pass is used.
CREATE INDEX plan_uses_pass_idx ON plan_uses (pass_id) WHERE pass_id IS NOT NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0360_create_plan_passes.sql', now(), 'kaam-build@localhost');
