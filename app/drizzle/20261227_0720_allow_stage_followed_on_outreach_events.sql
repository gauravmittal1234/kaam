-- Migration: 20261227_0720_allow_stage_followed_on_outreach_events
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Record on the tracker that a pitch's stage moved because of an interview or an offer
-- Rollback: Manual: remove 'stage_followed' rows, then put the earlier CHECK back

ALTER TABLE outreach_events DROP CONSTRAINT outreach_events_kind_valid;
ALTER TABLE outreach_events ADD CONSTRAINT outreach_events_kind_valid CHECK (
  kind IN ('send_requested', 'sent', 'send_failed', 'follow_up_planned', 'follow_up_drafted',
           'follow_up_approved', 'follow_up_sent', 'follow_up_skipped', 'follow_ups_cancelled',
           'follow_ups_restored', 'reply_received', 'auto_reply_received', 'bounced',
           'reply_sent', 'link_viewed', 'opened_linkedin', 'opened_whatsapp',
           'stage_changed', 'stage_followed', 'page_turned_off', 'page_turned_on'));

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0720_allow_stage_followed_on_outreach_events.sql', now(), 'kaam-build@localhost');
