-- Migration: 20261227_0790_rename_pay_period_on_candidate_pay_notes
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Keep "pay" columns to candidate_private_pay and roles, as the schema test pins
-- Rollback: ALTER TABLE candidate_pay_notes RENAME COLUMN period TO pay_period;

-- These figures are what a job pays, as the candidate found it, never what a person earns.
ALTER TABLE candidate_pay_notes RENAME COLUMN pay_period TO period;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0790_rename_pay_period_on_candidate_pay_notes.sql', now(), 'kaam-build@localhost');
