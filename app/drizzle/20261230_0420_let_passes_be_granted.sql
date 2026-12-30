-- Migration: 20261230_0420_let_passes_be_granted
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: A pass can be a grant of Rolish, with nothing paid for it. A purchase remembers the
--   screen it began on, and when somebody first told us that it was paid.
-- Rollback: only while there is no granted pass. Drop the three columns and the two constraints
--   named *_fits_kind, and put back plan_passes_price_positive (price_paise > 0) and
--   plan_passes_paid_fits ((status IN ('started', 'closed')) = (charge_id IS NULL)).

ALTER TABLE plan_passes
  -- bought: money was asked for. granted: given by Rolish, never paid, never refunded.
  ADD COLUMN kind varchar(10) NOT NULL DEFAULT 'bought',
  -- Where the buyer was working: "/pitches/new?role=12". A path of ours, checked against a list.
  ADD COLUMN back_to varchar(80),
  -- A signed return or notice said that this was paid. Proof is still the service's own record.
  ADD COLUMN payment_heard_at timestamptz,
  ADD CONSTRAINT plan_passes_kind_valid CHECK (kind IN ('bought', 'granted')),
  DROP CONSTRAINT plan_passes_price_positive,
  DROP CONSTRAINT plan_passes_paid_fits,
  ADD CONSTRAINT plan_passes_price_fits_kind CHECK (
    (kind = 'bought' AND price_paise > 0) OR (kind = 'granted' AND price_paise = 0)),
  ADD CONSTRAINT plan_passes_paid_fits_kind CHECK (
    CASE WHEN kind = 'granted'
      THEN charge_id IS NULL AND status = 'active' AND refund_asked_at IS NULL
      ELSE (status IN ('started', 'closed')) = (charge_id IS NULL) END);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0420_let_passes_be_granted.sql', now(), 'kaam-build@localhost');
