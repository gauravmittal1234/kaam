-- Migration: 20261227_1900_allow_linkedin_resume_source
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: A profile may also be read from a person's own LinkedIn data export
-- Rollback: UPDATE resume_files SET source = 'text' WHERE source = 'linkedin'; ALTER TABLE resume_files DROP CONSTRAINT resume_files_source_valid, ADD CONSTRAINT resume_files_source_valid CHECK (source IN ('pdf', 'text'));

-- What is kept is the text the draft was read from, never the export itself.
ALTER TABLE resume_files
  DROP CONSTRAINT resume_files_source_valid,
  ADD CONSTRAINT resume_files_source_valid CHECK (source IN ('pdf', 'text', 'linkedin'));

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_1900_allow_linkedin_resume_source.sql', now(), 'kaam-build@localhost');
