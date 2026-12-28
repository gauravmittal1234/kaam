-- Migration: 20261229_0720_add_replaces_message_to_outreach_messages
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: When an address bounces, the same email is made ready for the next person on the pitch
-- Rollback: ALTER TABLE outreach_messages DROP COLUMN replaces_message_id, DROP COLUMN carries_files;

ALTER TABLE outreach_messages
  -- The email that came back undelivered, whose words this one takes over.
  ADD COLUMN replaces_message_id integer REFERENCES outreach_messages (id),
  -- The case study and the resume go with it, as they did with that one.
  ADD COLUMN carries_files boolean NOT NULL DEFAULT false;
CREATE INDEX outreach_messages_replaces_idx ON outreach_messages (replaces_message_id)
  WHERE replaces_message_id IS NOT NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261229_0720_add_replaces_message_to_outreach_messages.sql', now(), 'kaam-build@localhost');
