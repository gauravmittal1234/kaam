-- Migration: 20261230_0410_add_web_photo_keys
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: A person's photo for their web resume, and the copy of it on the page that is up
-- Rollback: ALTER TABLE resume_settings DROP COLUMN web_photo_key; ALTER TABLE resume_pages DROP COLUMN photo_key;

-- Where the pictures are in storage. NULL: none. The page has a copy of its own, made when it is
-- published, so that only what the person put up is public. Both are erased with the account.
ALTER TABLE resume_settings
  ADD COLUMN web_photo_key varchar(200);
ALTER TABLE resume_pages
  ADD COLUMN photo_key varchar(200);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0410_add_web_photo_keys.sql', now(), 'kaam-build@localhost');
