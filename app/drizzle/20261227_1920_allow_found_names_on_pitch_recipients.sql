-- Migration: 20261227_1920_allow_found_names_on_pitch_recipients
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: A recipient can be a person the email finder named, with why they were chosen and where they were seen
-- Rollback: DELETE FROM pitch_recipients WHERE name_source = 'finder'; ALTER TABLE pitch_recipients DROP CONSTRAINT pitch_recipients_found_has_reason, DROP CONSTRAINT pitch_recipients_provenance_valid, DROP CONSTRAINT pitch_recipients_found_url_web, DROP CONSTRAINT pitch_recipients_name_source_valid, ADD CONSTRAINT pitch_recipients_name_source_valid CHECK (name_source IN ('job_post', 'candidate')), DROP COLUMN found_reason, DROP COLUMN email_provenance, DROP COLUMN found_source_url;

ALTER TABLE pitch_recipients
  -- Why this person, in words for the candidate. Only for a name from the email finder.
  ADD COLUMN found_reason varchar(300),
  -- Only for an address from the email finder, when it says.
  ADD COLUMN email_provenance varchar(10),
  ADD COLUMN found_source_url varchar(500),
  DROP CONSTRAINT pitch_recipients_name_source_valid,
  ADD CONSTRAINT pitch_recipients_name_source_valid
    CHECK (name_source IN ('job_post', 'candidate', 'finder')),
  ADD CONSTRAINT pitch_recipients_provenance_valid
    CHECK (email_provenance IN ('web', 'worked_out')),
  ADD CONSTRAINT pitch_recipients_found_url_web CHECK (found_source_url ~ '^https?://'),
  -- A name from the finder always comes with its address and a reason.
  ADD CONSTRAINT pitch_recipients_found_has_reason
    CHECK (name_source IS DISTINCT FROM 'finder'
      OR (email_source IS NOT DISTINCT FROM 'finder' AND found_reason IS NOT NULL));

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_1920_allow_found_names_on_pitch_recipients.sql', now(), 'kaam-build@localhost');
