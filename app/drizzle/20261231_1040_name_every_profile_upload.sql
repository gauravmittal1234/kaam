-- Migration: 20261231_1040_name_every_profile_upload
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Every upload to a Naukri profile has its own file name, so that the page shows which one is there
-- Rollback: ALTER TABLE apply_profile_resumes DROP COLUMN upload_at

ALTER TABLE apply_profile_resumes
  -- The moment in the name of the last file that a browser was given. NULL: none yet, and then the name has no moment
  ADD COLUMN upload_at timestamptz;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261231_1040_name_every_profile_upload.sql', now(), 'kaam-build@localhost');
