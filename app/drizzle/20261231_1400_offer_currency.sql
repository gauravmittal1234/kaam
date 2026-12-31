-- Migration: 20261231_1400_offer_currency
-- Author: rolish-build
-- Database: postgres/primary
-- Purpose: A team can make an offer in the currency the work is paid in, not only a candidate who types one in
-- Rollback: put the check of 20261231_1210 back, once no offer of a team is in another currency

ALTER TABLE offers
  DROP CONSTRAINT offers_currency_valid,
  ADD CONSTRAINT offers_currency_valid CHECK (currency ~ '^[A-Z]{3}$');

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261231_1400_offer_currency.sql', now(), 'rolish-build@localhost');
