-- Migration: 20261226_2010_make_sends_durable
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Record that a message was handed to the mailbox on its own, before anything else that follows from sending (review 04, findings 2 and 36)
-- Rollback: ALTER TABLE pitches DROP CONSTRAINT pitches_send_lock_while_approved; ALTER TABLE pitches DROP COLUMN send_locked_at; ALTER TABLE outreach_messages DROP CONSTRAINT outreach_messages_handed_is_kept, DROP CONSTRAINT outreach_messages_handed_complete, DROP CONSTRAINT outreach_messages_sending_complete, DROP COLUMN handed_at, DROP COLUMN send_started_at, DROP COLUMN send_hash, DROP COLUMN send_key, DROP COLUMN queued_at; then restore the two earlier CHECKs without 'sending' (no row may be in that status).

-- When the candidate pressed Send. A message still waiting a day later is given up on.
ALTER TABLE outreach_messages ADD COLUMN queued_at timestamptz;
-- The key the mailbox is given for this send. It holds a fingerprint of the exact mail, so
-- different text is never the same key.
ALTER TABLE outreach_messages ADD COLUMN send_key varchar(120);
-- SHA-256 over the exact mail handed over: recipients, subject, text, attachments, thread.
ALTER TABLE outreach_messages ADD COLUMN send_hash char(64);
-- When the send was committed to, before the mailbox was called.
ALTER TABLE outreach_messages ADD COLUMN send_started_at timestamptz;
-- When the mailbox answered that it has the message. Written in its own statement.
ALTER TABLE outreach_messages ADD COLUMN handed_at timestamptz;

-- 'sending': committed to, the mailbox is being (or has been) called, the result is not
-- recorded in full yet. The checks below scan the table once each; it is small.
ALTER TABLE outreach_messages DROP CONSTRAINT outreach_messages_status_valid;
ALTER TABLE outreach_messages ADD CONSTRAINT outreach_messages_status_valid CHECK (
  status IN ('planned', 'drafting', 'needs_approval', 'approved', 'queued', 'sending', 'sent',
             'failed', 'skipped', 'cancelled')
);

ALTER TABLE outreach_messages DROP CONSTRAINT outreach_messages_sendable_is_approved;
ALTER TABLE outreach_messages ADD CONSTRAINT outreach_messages_sendable_is_approved CHECK (
  status NOT IN ('approved', 'queued', 'sending', 'sent') OR
  (approved_hash IS NOT NULL AND subject IS NOT NULL AND body IS NOT NULL)
);

-- Nothing is being sent without the key and fingerprint it is sent under.
ALTER TABLE outreach_messages ADD CONSTRAINT outreach_messages_sending_complete CHECK (
  status <> 'sending' OR
  (send_key IS NOT NULL AND send_hash IS NOT NULL AND send_started_at IS NOT NULL)
);

-- Handed over means: the mailbox's own ids for it, and the key it went under.
ALTER TABLE outreach_messages ADD CONSTRAINT outreach_messages_handed_complete CHECK (
  handed_at IS NULL OR
  (provider_message_id IS NOT NULL AND provider_thread_id IS NOT NULL AND
   send_key IS NOT NULL AND send_hash IS NOT NULL)
);

-- A message the mailbox has taken can never be recorded as failed, cancelled or unsent.
ALTER TABLE outreach_messages ADD CONSTRAINT outreach_messages_handed_is_kept CHECK (
  handed_at IS NULL OR status IN ('sending', 'sent')
);

-- Set while the first email of this pitch is being sent: the pitch cannot be changed and
-- its approval cannot be cancelled until the send has ended one way or the other.
ALTER TABLE pitches ADD COLUMN send_locked_at timestamptz;
ALTER TABLE pitches
  ADD CONSTRAINT pitches_send_lock_while_approved
  CHECK (send_locked_at IS NULL OR status = 'approved');

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261226_2010_make_sends_durable.sql', now(), 'kaam-build@localhost');
