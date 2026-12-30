-- Migration: 20261230_0510_add_web_story_pictures
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: The pictures in a person's work stories on their web resume, and the copies on the page that is up
-- Rollback: ALTER TABLE resume_settings DROP COLUMN picture_keys; ALTER TABLE resume_pages DROP COLUMN picture_keys;

-- Where the pictures are in storage; what they show and in which story is in the settings. The page
-- has copies of its own, made when it is published. Both are erased with the account.
ALTER TABLE resume_settings
  ADD COLUMN picture_keys varchar(200)[] NOT NULL DEFAULT '{}';
ALTER TABLE resume_pages
  ADD COLUMN picture_keys varchar(200)[] NOT NULL DEFAULT '{}';

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0510_add_web_story_pictures.sql', now(), 'kaam-build@localhost');
