-- Migration: 20261230_0220_add_about_to_companies
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: A few words about a company, written by its own hiring team
-- Rollback: ALTER TABLE companies DROP COLUMN about;

-- Always the team's own words, and shown as such, so it needs no row in company_fact_sources.
-- NULL: nothing was written.
ALTER TABLE companies
  ADD COLUMN about varchar(300);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0220_add_about_to_companies.sql', now(), 'kaam-build@localhost');
