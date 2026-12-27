-- Migration: 20261227_1100_add_hold_to_companies
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: A hold staff put on a company, which overrides its review until they lift it
-- Rollback: ALTER TABLE companies DROP CONSTRAINT companies_hold_complete, DROP CONSTRAINT companies_hold_reason_valid, DROP COLUMN held_at, DROP COLUMN hold_reason, DROP COLUMN held_by;

ALTER TABLE companies
  ADD COLUMN held_at     timestamptz,
  ADD COLUMN hold_reason varchar(20),
  -- Who did it, as a label such as "staff:100": staff are not users.
  ADD COLUMN held_by     varchar(60);

ALTER TABLE companies
  ADD CONSTRAINT companies_hold_reason_valid
    CHECK (hold_reason IN ('identity', 'misuse', 'reports', 'review_withdrawn', 'other')),
  ADD CONSTRAINT companies_hold_complete
    CHECK (num_nonnulls(held_at, hold_reason, held_by) IN (0, 3));

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_1100_add_hold_to_companies.sql', now(), 'kaam-build@localhost');
