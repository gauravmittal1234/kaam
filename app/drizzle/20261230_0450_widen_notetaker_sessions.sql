-- Migration: 20261230_0450_widen_notetaker_sessions
-- Author: rolish-build
-- Database: postgres/primary
-- Purpose: Recordings made from the Rolish page, in a room, from memory or from a file
-- Rollback: ALTER TABLE notetaker_sessions DROP COLUMN source, DROP COLUMN setting,
--           DROP COLUMN others_name, DROP COLUMN edited_at;

ALTER TABLE notetaker_sessions
  -- What sent it: the browser extension, a Rolish page, or a file the person made themselves.
  ADD COLUMN source varchar(20) NOT NULL DEFAULT 'extension',
  -- 'call': each side has its own track. 'room': one microphone hears everybody, in person or
  -- beside a phone. 'memo': the candidate alone, saying what they remember afterwards.
  ADD COLUMN setting varchar(20) NOT NULL DEFAULT 'call',
  -- What the candidate calls the other side. Typed by them, never guessed.
  ADD COLUMN others_name varchar(80),
  -- Words or speakers were changed after the notes were written.
  ADD COLUMN edited_at timestamptz,
  ADD CONSTRAINT notetaker_sessions_source_valid CHECK (source IN ('extension', 'page', 'file')),
  ADD CONSTRAINT notetaker_sessions_setting_valid CHECK (setting IN ('call', 'room', 'memo')),
  -- A room is always other people's voices too, so it always needs them told. A memo never is.
  ADD CONSTRAINT notetaker_sessions_setting_fits CHECK (
    setting = 'call'
    OR (setting = 'room' AND mode = 'everyone')
    OR (setting = 'memo' AND mode = 'mic_only' AND mic_only_basis IS NULL));

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0450_widen_notetaker_sessions.sql', now(), 'rolish-build@localhost');
