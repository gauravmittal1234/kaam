-- Migration: 20261231_1400_offer_currency
-- Author: rolish-build
-- Database: postgres/primary
-- Purpose: An offer for work abroad is made in the currency it is paid in. Every offer until now was in rupees
-- Rollback: ALTER TABLE offers DROP COLUMN currency;

ALTER TABLE offers
  -- What the amounts are in. The amounts are whole units of it.
  ADD COLUMN currency char(3) NOT NULL DEFAULT 'INR'
    CONSTRAINT offers_currency_check CHECK (currency ~ '^[A-Z]{3}$');

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261231_1400_offer_currency.sql', now(), 'rolish-build@localhost');
