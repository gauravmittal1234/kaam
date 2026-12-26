-- Migration: 20261226_2210_add_work_email_recheck
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Record when a hiring user last proved their work email again
-- Rollback: ALTER TABLE hiring_profiles DROP COLUMN work_email_rechecked_at;

-- Adding a nullable column with no default does not rewrite the table. The first check
-- stays in work_email_verified_at: it decides which sent pitches the person may see.
ALTER TABLE hiring_profiles ADD COLUMN work_email_rechecked_at timestamptz;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261226_2210_add_work_email_recheck.sql', now(), 'kaam-build@localhost');
