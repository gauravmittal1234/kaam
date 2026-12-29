-- Migration: 20261229_1300_allow_docx_resume_source
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: A resume may also be given as a Word file (.docx)
-- Rollback: UPDATE resume_files SET source = 'text', storage_key = text_storage_key WHERE source = 'docx'; ALTER TABLE resume_files DROP CONSTRAINT resume_files_source_valid, ADD CONSTRAINT resume_files_source_valid CHECK (source IN ('pdf', 'text', 'linkedin'));

-- The file is kept as it came, and its words beside it (text_storage_key).
ALTER TABLE resume_files
  DROP CONSTRAINT resume_files_source_valid,
  ADD CONSTRAINT resume_files_source_valid CHECK (source IN ('pdf', 'docx', 'text', 'linkedin'));

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261229_1300_allow_docx_resume_source.sql', now(), 'kaam-build@localhost');
