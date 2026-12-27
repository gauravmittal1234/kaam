-- Migration: 20261228_0600_add_approved_contact_to_pitches
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Keep the contact line that was approved with a pitch's resume
-- Rollback: ALTER TABLE pitches DROP COLUMN approved_contact;

-- Additive. NULL: approved before the resume of a pitch had a contact line, so it has none.
ALTER TABLE pitches ADD COLUMN approved_contact jsonb;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261228_0600_add_approved_contact_to_pitches.sql', now(), 'kaam-build@localhost');
