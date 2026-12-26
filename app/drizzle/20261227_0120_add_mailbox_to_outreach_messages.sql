-- Migration: 20261227_0120_add_mailbox_to_outreach_messages
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Remember which mailbox a message goes from, and let a candidate settle a send that could not be confirmed
-- Rollback: restore outreach_messages_sent_complete as in 20261226_1401 (no row may have settled_at set); ALTER TABLE outreach_messages DROP COLUMN mailbox_id, DROP COLUMN settled_at, DROP COLUMN send_round;

-- Null with a mail adapter that has no mailboxes (the development mailbox).
ALTER TABLE outreach_messages ADD COLUMN mailbox_id integer REFERENCES mailboxes (id);
-- The candidate said it is in their Sent folder, and the mailbox could not be asked or did
-- not show it. Such a message has no ids, so its thread cannot be read.
ALTER TABLE outreach_messages ADD COLUMN settled_at timestamptz;
-- Goes up when the candidate says a send never arrived: the next send gets a new key, and
-- the old key can never be used again.
ALTER TABLE outreach_messages ADD COLUMN send_round smallint NOT NULL DEFAULT 0;

-- Scans the table once; it is small.
ALTER TABLE outreach_messages DROP CONSTRAINT outreach_messages_sent_complete;
ALTER TABLE outreach_messages ADD CONSTRAINT outreach_messages_sent_complete CHECK (
  (status = 'sent') = (sent_at IS NOT NULL) AND
  (sent_at IS NULL OR settled_at IS NOT NULL OR
   (provider_message_id IS NOT NULL AND provider_thread_id IS NOT NULL))
);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0120_add_mailbox_to_outreach_messages.sql', now(), 'kaam-build@localhost');
