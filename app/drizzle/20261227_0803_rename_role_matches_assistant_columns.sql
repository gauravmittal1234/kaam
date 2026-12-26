-- Migration: 20261227_0803_rename_role_matches_assistant_columns
-- Author: rolish-build
-- Database: postgres/primary
-- Purpose: Name the two columns after who reads them: they hold no pay, and only candidate_private_pay may have a column about a person's pay
-- Rollback: ALTER TABLE role_matches RENAME COLUMN score_for_assistants TO score_without_pay; ALTER TABLE role_matches RENAME COLUMN is_outside_for_assistants TO is_outside_without_pay;

ALTER TABLE role_matches RENAME COLUMN score_without_pay TO score_for_assistants;
ALTER TABLE role_matches RENAME COLUMN is_outside_without_pay TO is_outside_for_assistants;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0803_rename_role_matches_assistant_columns.sql', now(), 'rolish-build@localhost');
