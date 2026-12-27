-- Migration: 20261228_0100_add_self_sent_pitches
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Record a pitch the candidate sent themself, a reply they chose not to answer, and that they were told their Gmail connection ended
-- Rollback: Manual: remove 'self_sent' and 'self_sent_undone' rows and put the earlier CHECK back;
--   ALTER TABLE pitches DROP COLUMN self_sent_on, DROP COLUMN self_sent_via, DROP COLUMN self_sent_stage;
--   ALTER TABLE outreach_replies DROP COLUMN answer_dismissed_at;
--   ALTER TABLE mailboxes DROP COLUMN reconnect_told_at

-- The candidate's own word: Rolish sent nothing, so sent_at stays null.
ALTER TABLE pitches
  ADD COLUMN self_sent_on date,
  ADD COLUMN self_sent_via varchar(12),
  -- Where they say it stands. A pitch Rolish sent keeps its stage in pitch_outreach.
  ADD COLUMN self_sent_stage varchar(10),
  ADD CONSTRAINT pitches_self_sent_complete CHECK (
    (self_sent_on IS NULL) = (self_sent_via IS NULL) AND
    (self_sent_on IS NULL) = (self_sent_stage IS NULL)),
  ADD CONSTRAINT pitches_self_sent_not_sent CHECK (self_sent_on IS NULL OR sent_at IS NULL),
  ADD CONSTRAINT pitches_self_sent_via_valid CHECK (
    self_sent_via IN ('company_page', 'linkedin', 'whatsapp', 'own_email', 'other')),
  ADD CONSTRAINT pitches_self_sent_stage_valid CHECK (
    self_sent_stage IN ('sent', 'replied', 'interview', 'offer', 'closed', 'not_a_fit', 'withdrawn'));

ALTER TABLE outreach_events DROP CONSTRAINT outreach_events_kind_valid;
ALTER TABLE outreach_events ADD CONSTRAINT outreach_events_kind_valid CHECK (
  kind IN ('send_requested', 'sent', 'send_failed', 'follow_up_planned', 'follow_up_drafted',
           'follow_up_approved', 'follow_up_sent', 'follow_up_skipped', 'follow_ups_cancelled',
           'follow_ups_restored', 'reply_received', 'auto_reply_received', 'bounced',
           'reply_sent', 'link_viewed', 'opened_linkedin', 'opened_whatsapp',
           'stage_changed', 'stage_followed', 'page_turned_off', 'page_turned_on',
           'self_sent', 'self_sent_undone'));

-- The candidate said this reply needs no answer. A later reply asks again.
ALTER TABLE outreach_replies ADD COLUMN answer_dismissed_at timestamptz;

-- When the candidate was emailed that Google ended the connection. Cleared on connecting again.
ALTER TABLE mailboxes ADD COLUMN reconnect_told_at timestamptz;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261228_0100_add_self_sent_pitches.sql', now(), 'kaam-build@localhost');
