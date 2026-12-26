-- Migration: 20261226_2230_add_reported_text_to_group_reports
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Keep the words that were reported with the report
-- Rollback: ALTER TABLE group_reports DROP COLUMN reported_text;

-- What the post or comment said when it was reported. Untrusted text, like the post itself;
-- blanked with the reporter's own words 180 days after the report is decided. Empty for a
-- report about a member.
ALTER TABLE group_reports ADD COLUMN reported_text varchar(4000);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261226_2230_add_reported_text_to_group_reports.sql', now(), 'kaam-build@localhost');
