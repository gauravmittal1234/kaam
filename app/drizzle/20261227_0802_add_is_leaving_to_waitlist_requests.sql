-- Migration: 20261227_0802_add_is_leaving_to_waitlist_requests
-- Author: rolish-build
-- Database: postgres/primary
-- Purpose: Count requests to leave the waitlist apart from requests to join it, so that a full join limit never stops anyone from leaving (review 08, finding 9)
-- Rollback: ALTER TABLE waitlist_requests DROP COLUMN is_leaving;

ALTER TABLE waitlist_requests ADD COLUMN is_leaving boolean NOT NULL DEFAULT false;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0802_add_is_leaving_to_waitlist_requests.sql', now(), 'rolish-build@localhost');
