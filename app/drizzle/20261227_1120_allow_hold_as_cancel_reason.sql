-- Migration: 20261227_1120_allow_hold_as_cancel_reason
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Follow-ups are cancelled when their company is put on hold
-- Rollback: UPDATE outreach_messages SET cancel_reason = 'stage' WHERE cancel_reason = 'hold'; ALTER TABLE outreach_messages DROP CONSTRAINT outreach_messages_cancel_reason_valid, ADD CONSTRAINT outreach_messages_cancel_reason_valid CHECK (cancel_reason IN ('reply', 'candidate', 'stage'));

ALTER TABLE outreach_messages
  DROP CONSTRAINT outreach_messages_cancel_reason_valid,
  ADD CONSTRAINT outreach_messages_cancel_reason_valid
    CHECK (cancel_reason IN ('reply', 'candidate', 'stage', 'hold'));

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_1120_allow_hold_as_cancel_reason.sql', now(), 'kaam-build@localhost');
