-- Migration: 20261230_0402_create_friend_invites
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: A personal invite link for each candidate, who joined by it and their first pitch
-- Rollback: DROP TABLE friend_joins; DROP TABLE friend_link_visits; DROP TABLE friend_links

-- /i/<code>. The code is random and says nothing about the person.
CREATE TABLE friend_links (
  id               integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id          integer NOT NULL REFERENCES users (id),
  code             varchar(24) NOT NULL,
  -- The one time they were asked, after a pitch, whether a friend would like this too.
  nudge_shown_at   timestamptz,
  nudge_closed_at  timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT friend_links_user_unique UNIQUE (user_id),
  CONSTRAINT friend_links_code_unique UNIQUE (code),
  CONSTRAINT friend_links_code_long CHECK (char_length(code) >= 16)
);

-- The page of the link was opened. A time and nothing else.
CREATE TABLE friend_link_visits (
  id          integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  -- NULL once the link is gone.
  link_id     integer REFERENCES friend_links (id),
  visited_at  timestamptz NOT NULL
);
-- Query: the newest visit of a link, and how many
CREATE INDEX friend_link_visits_link_idx ON friend_link_visits (link_id, visited_at DESC);

-- A new account made after opening the link. Both were told what the other sees.
CREATE TABLE friend_joins (
  id               integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  -- Each NULL once that person deleted their account.
  inviter_user_id  integer REFERENCES users (id),
  friend_user_id   integer REFERENCES users (id),
  joined_at        timestamptz NOT NULL,
  first_pitch_at   timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT friend_joins_friend_unique UNIQUE (friend_user_id),
  CONSTRAINT friend_joins_not_oneself CHECK (inviter_user_id <> friend_user_id)
);
-- Query: the friends of one person, newest first
CREATE INDEX friend_joins_inviter_idx ON friend_joins (inviter_user_id, joined_at DESC);
-- Query: the recurring look for first pitches
CREATE INDEX friend_joins_open_idx ON friend_joins (joined_at)
  WHERE first_pitch_at IS NULL AND friend_user_id IS NOT NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0402_create_friend_invites.sql', now(), 'kaam-build@localhost');
