-- Migration: 20261231_1210_allow_more_terms_on_offers
-- Author: rolish-build
-- Database: postgres/primary
-- Purpose: An offer a candidate types in can be in another currency, part time or an internship
-- Rollback: DELETE the offers with another currency or engagement; ALTER TABLE offers DROP COLUMN currency; then the old offers_terms_fit

ALTER TABLE offers
  -- Whole units of it. Never converted.
  ADD COLUMN currency varchar(3) NOT NULL DEFAULT 'INR',
  ADD CONSTRAINT offers_currency_valid CHECK (
    currency ~ '^[A-Z]{3}$' AND (currency = 'INR' OR source = 'outside')),
  DROP CONSTRAINT offers_terms_fit,
  ADD CONSTRAINT offers_terms_fit CHECK (
    (engagement = 'full_time' AND fixed_yearly IS NOT NULL
       AND rate IS NULL AND rate_period IS NULL AND length_months IS NULL)
    OR ((engagement IN ('contract', 'project')
         OR (engagement IN ('part_time', 'internship') AND source = 'outside'))
       AND rate IS NOT NULL AND rate_period IS NOT NULL
       AND fixed_yearly IS NULL AND variable_yearly IS NULL AND joining_bonus IS NULL));

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261231_1210_allow_more_terms_on_offers.sql', now(), 'rolish-build@localhost');
