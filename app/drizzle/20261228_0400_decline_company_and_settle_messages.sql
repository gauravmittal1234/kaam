-- Migration: 20261228_0400_decline_company_and_settle_messages
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Staff can decline a company that waits for review, and a candidate can say a hiring message needs no answer
-- Rollback: Manual: lift the holds with reason 'declined' and delete the 'declined' notices, put the earlier CHECKs back;
--   ALTER TABLE application_messages DROP COLUMN answer_dismissed_at

-- Declined is a hold that says no: every check on holds already covers it.
ALTER TABLE companies DROP CONSTRAINT companies_hold_reason_valid;
ALTER TABLE companies ADD CONSTRAINT companies_hold_reason_valid
  CHECK (hold_reason IN ('identity', 'misuse', 'reports', 'review_withdrawn', 'other', 'declined'));

ALTER TABLE hiring_decision_notices DROP CONSTRAINT hiring_decision_notices_decision_valid;
ALTER TABLE hiring_decision_notices ADD CONSTRAINT hiring_decision_notices_decision_valid CHECK (
  (company_id IS NOT NULL AND held_company_id IS NULL
    AND decision IN ('approved', 'on_hold', 'declined'))
  OR (company_id IS NULL AND held_company_id IS NOT NULL
    AND decision IN ('attached', 'created', 'refused')));

-- The candidate said this message needs no answer. A later message asks again.
ALTER TABLE application_messages ADD COLUMN answer_dismissed_at timestamptz;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261228_0400_decline_company_and_settle_messages.sql', now(), 'kaam-build@localhost');
