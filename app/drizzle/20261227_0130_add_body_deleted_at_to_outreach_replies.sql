-- Migration: 20261227_0130_add_body_deleted_at_to_outreach_replies
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Disconnecting a mailbox deletes the text read from it and keeps the fact that a reply came
-- Rollback: ALTER TABLE outreach_replies DROP CONSTRAINT outreach_replies_deleted_is_empty, DROP COLUMN body_deleted_at;

ALTER TABLE outreach_replies ADD COLUMN body_deleted_at timestamptz;
ALTER TABLE outreach_replies ADD CONSTRAINT outreach_replies_deleted_is_empty CHECK (
  body_deleted_at IS NULL OR (body = '' AND from_address = '' AND from_name IS NULL)
);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0130_add_body_deleted_at_to_outreach_replies.sql', now(), 'kaam-build@localhost');
