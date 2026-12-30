-- Migration: 20261230_0493_add_prices_to_insider_profiles
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Let an insider choose a price for each session length
-- Rollback: ALTER TABLE insider_profiles DROP COLUMN prices_paise;

ALTER TABLE insider_profiles
  -- One for each of session_minutes, in the same order. Which prices can be chosen is in the code.
  ADD COLUMN prices_paise integer[];

-- Everyone keeps the price they had: Rs 600 for 20 minutes, Rs 1,500 for 45.
UPDATE insider_profiles SET prices_paise = ARRAY(
  SELECT CASE WHEN m = 20 THEN 60000 ELSE 150000 END
  FROM unnest(session_minutes) WITH ORDINALITY AS t(m, n) ORDER BY n);

ALTER TABLE insider_profiles
  ALTER COLUMN prices_paise SET NOT NULL,
  ADD CONSTRAINT insider_profiles_prices_fit CHECK (
    cardinality(prices_paise) = cardinality(session_minutes) AND 0 < ALL (prices_paise));

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0493_add_prices_to_insider_profiles.sql', now(), 'kaam-build@localhost');
