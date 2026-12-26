-- Migration: 20261227_0205_create_dev_payments
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: What the stand-in payment service "took" and "gave back". No money is ever involved.
-- Rollback: DROP TABLE dev_payments;

-- Read and written only by the development adapter behind PaymentsPort. In a table because
-- the web server and the worker are two processes. Append-only, so no updated_at.
CREATE TABLE dev_payments (
  id                integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  kind              varchar(10) NOT NULL,
  reference         varchar(120) NOT NULL,
  user_id           integer REFERENCES users (id),
  -- For a refund: the charge it gives back.
  charge_id         integer REFERENCES dev_payments (id),
  amount_paise      integer NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dev_payments_reference_unique UNIQUE (kind, reference),
  CONSTRAINT dev_payments_kind_valid CHECK (kind IN ('charge', 'refund')),
  CONSTRAINT dev_payments_amount_positive CHECK (amount_paise > 0),
  CONSTRAINT dev_payments_fits CHECK (
    (kind = 'charge' AND charge_id IS NULL AND user_id IS NOT NULL)
    OR (kind = 'refund' AND charge_id IS NOT NULL))
);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0205_create_dev_payments.sql', now(), 'kaam-build@localhost');
