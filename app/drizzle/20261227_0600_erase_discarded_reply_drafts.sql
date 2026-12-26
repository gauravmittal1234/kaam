-- Migration: 20261227_0600_erase_discarded_reply_drafts
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Reply drafts the candidate threw away kept their text and the other person's name
--          and address, also after disconnecting. The app now erases them; this does it for
--          the ones already stored. Data only.
-- Rollback: None. The erased text cannot be brought back, which is the point.

UPDATE outreach_messages
SET status = 'cancelled', cancel_reason = 'candidate', approved_at = NULL, approved_hash = NULL,
    subject = NULL, body = NULL, evidence = '[]', to_name = NULL, to_email = '',
    failure = NULL, draft_failure = NULL, updated_at = now()
WHERE kind = 'reply'
  AND (
    status = 'cancelled'
    -- An answer that did not go, to a reply that was erased on disconnecting.
    OR (status = 'failed' AND EXISTS (
      SELECT 1 FROM outreach_replies
      WHERE outreach_replies.id = outreach_messages.reply_to_reply_id
        AND outreach_replies.body_deleted_at IS NOT NULL))
  );

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0600_erase_discarded_reply_drafts.sql', now(), 'kaam-build@localhost');
