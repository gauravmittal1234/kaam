-- Migration: 20261230_0320_add_photo_key_to_resume_settings
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: A photo for the few resume types that carry one, on the person's own files only
-- Rollback: ALTER TABLE resume_settings DROP COLUMN photo_key;

-- Where the picture is in storage. NULL: none was added. Erased with the account.
ALTER TABLE resume_settings
  ADD COLUMN photo_key varchar(200);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0320_add_photo_key_to_resume_settings.sql', now(), 'kaam-build@localhost');
