-- Migration: 20261229_0810_create_search_parties
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: A search party: a small private group whose members may show a weekly count and ask each other to read a page
-- Rollback: DROP TABLE group_page_reads; ALTER TABLE group_members DROP COLUMN is_count_shown; ALTER TABLE groups DROP CONSTRAINT groups_party_is_private, DROP COLUMN is_party;

-- A party is a group, so what holds for groups holds for it. It can never be open.
ALTER TABLE groups
  ADD COLUMN is_party boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT groups_party_is_private CHECK (NOT is_party OR join_mode = 'invite');

-- Off until the member turns it on. Off again when the membership ends.
ALTER TABLE group_members ADD COLUMN is_count_shown boolean NOT NULL DEFAULT false;

-- One page its owner lets one party read. The row is the permission: it is deleted when the
-- owner stops it, leaves, or deletes the pitch, and nothing of the page is copied here.
CREATE TABLE group_page_reads (
  id             integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  group_id       integer NOT NULL REFERENCES groups (id),
  owner_user_id  integer NOT NULL REFERENCES users (id),
  pitch_id       integer NOT NULL REFERENCES pitches (id) ON DELETE CASCADE,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT group_page_reads_once UNIQUE (group_id, pitch_id)
);

-- Query: SELECT ... FROM group_page_reads WHERE owner_user_id = $1 (leaving, account deletion)
CREATE INDEX group_page_reads_owner_idx ON group_page_reads (owner_user_id);
-- Query: DELETE FROM pitches WHERE id = $1 (the cascade above)
CREATE INDEX group_page_reads_pitch_idx ON group_page_reads (pitch_id);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261229_0810_create_search_parties.sql', now(), 'kaam-build@localhost');
