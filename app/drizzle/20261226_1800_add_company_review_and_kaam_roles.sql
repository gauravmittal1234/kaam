-- Migration: 20261226_1800_add_company_review_and_kaam_roles
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Companies added by hiring users start "not reviewed"; roles can be posted on Kaam
-- Rollback: ALTER TABLE roles DROP CONSTRAINT roles_provider_valid; ALTER TABLE roles ADD CONSTRAINT roles_provider_valid CHECK (provider IN ('greenhouse', 'lever', 'ashby', 'manual')); ALTER TABLE companies DROP COLUMN reviewed_at, DROP COLUMN created_by_user_id;

-- Additive only: existing rows keep working with both new columns NULL.
ALTER TABLE companies
  -- Set by an admin after checking the company is what it says. NULL: not reviewed.
  -- Until it is set, candidates are never shown this company as verified.
  ADD COLUMN reviewed_at        timestamptz,
  -- The hiring user who added the company, when one did.
  ADD COLUMN created_by_user_id integer REFERENCES users (id);

-- 'kaam': posted on Kaam by a hiring user whose work email was checked.
-- Quick on this table's size; takes a brief lock while existing rows are re-checked.
ALTER TABLE roles DROP CONSTRAINT roles_provider_valid;
ALTER TABLE roles ADD CONSTRAINT roles_provider_valid
  CHECK (provider IN ('greenhouse', 'lever', 'ashby', 'manual', 'kaam'));

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261226_1800_add_company_review_and_kaam_roles.sql', now(), 'kaam-build@localhost');
