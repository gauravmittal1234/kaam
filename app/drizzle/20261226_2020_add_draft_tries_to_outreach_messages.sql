-- Migration: 20261226_2020_add_draft_tries_to_outreach_messages
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Count failed tries at drafting a follow-up, so the system stops trying by itself after a few (review 04, finding 22)
-- Rollback: ALTER TABLE outreach_messages DROP CONSTRAINT outreach_messages_draft_tries_valid; ALTER TABLE outreach_messages DROP COLUMN draft_tries;

ALTER TABLE outreach_messages ADD COLUMN draft_tries smallint NOT NULL DEFAULT 0;
ALTER TABLE outreach_messages ADD CONSTRAINT outreach_messages_draft_tries_valid
  CHECK (draft_tries >= 0);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261226_2020_add_draft_tries_to_outreach_messages.sql', now(), 'kaam-build@localhost');
