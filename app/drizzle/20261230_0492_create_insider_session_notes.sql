-- Migration: 20261230_0492_create_insider_session_notes
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: What each of the two writes down for themselves about a session
-- Rollback: DROP TABLE insider_session_notes;

CREATE TABLE insider_session_notes (
  id                  integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  insider_session_id  integer NOT NULL REFERENCES insider_sessions (id),
  -- Read by this person only: not by the other one, and not by Rolish.
  user_id             integer NOT NULL REFERENCES users (id),
  body                varchar(4000) NOT NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT insider_session_notes_one_each UNIQUE (insider_session_id, user_id)
);

-- Query: everything one person wrote, to erase it.
CREATE INDEX insider_session_notes_user_idx ON insider_session_notes (user_id);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0492_create_insider_session_notes.sql', now(), 'kaam-build@localhost');
