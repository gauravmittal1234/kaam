-- Migration: 20261227_0760_add_engagement_to_roles
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Whether a role is full time, a contract or a one-off project, and pay for a whole project
-- Rollback: ALTER TABLE roles DROP COLUMN contract_months, DROP COLUMN engagement;
--           restore roles_pay_interval_valid without 'project'

ALTER TABLE roles
  -- NULL = the posting does not say. Never guessed.
  ADD COLUMN engagement varchar(20),
  ADD COLUMN contract_months smallint,
  ADD CONSTRAINT roles_engagement_valid CHECK (engagement IN ('full_time', 'contract', 'project')),
  ADD CONSTRAINT roles_contract_months_range CHECK (contract_months BETWEEN 1 AND 60),
  ADD CONSTRAINT roles_contract_months_only_contract
    CHECK (contract_months IS NULL OR (engagement IS NOT NULL AND engagement = 'contract')),
  DROP CONSTRAINT roles_pay_interval_valid,
  ADD CONSTRAINT roles_pay_interval_valid
    CHECK (pay_interval IN ('year', 'month', 'week', 'day', 'hour', 'project', 'unstated'));

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0760_add_engagement_to_roles.sql', now(), 'kaam-build@localhost');
