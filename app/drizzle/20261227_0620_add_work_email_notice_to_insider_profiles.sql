-- Migration: 20261227_0620_add_work_email_notice_to_insider_profiles
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Tell an insider once, before their work-email check ends, that it has to be done again
-- Rollback: ALTER TABLE insider_profiles DROP COLUMN work_email_notice_sent_at;

ALTER TABLE insider_profiles
  -- When the notice about the present check went. Empty again after each new check.
  ADD COLUMN work_email_notice_sent_at timestamptz;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0620_add_work_email_notice_to_insider_profiles.sql', now(), 'kaam-build@localhost');
