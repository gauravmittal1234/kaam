-- Migration: 20261229_0900_create_spoken_profiles
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Five spoken or typed answers, until the person has confirmed the profile lines made of them
-- Rollback: DROP TABLE spoken_answers; DROP TABLE spoken_sets;

-- One time of answering. What was said goes when the lines are confirmed, or after a day. The
-- emptied row stays two days, for the daily limit.
CREATE TABLE spoken_sets (
  id          integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id     integer NOT NULL REFERENCES users (id),
  -- Made by the browser, so that sending twice after a lost connection gives one set.
  client_key  uuid NOT NULL,
  status      varchar(8) NOT NULL DEFAULT 'writing',
  failure     varchar(8),
  -- Not confirmed by anybody. Always read through `spokenDraftSchema`.
  draft       jsonb,
  try_count   smallint NOT NULL DEFAULT 1,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT spoken_sets_client_unique UNIQUE (user_id, client_key),
  CONSTRAINT spoken_sets_status_valid
    CHECK (status IN ('writing', 'ready', 'failed', 'done', 'dropped')),
  CONSTRAINT spoken_sets_failure_valid
    CHECK (failure IS NULL OR failure IN ('service', 'limit', 'silent', 'nothing')),
  CONSTRAINT spoken_sets_failure_fits CHECK ((status = 'failed') = (failure IS NOT NULL)),
  CONSTRAINT spoken_sets_draft_fits CHECK ((status = 'ready') = (draft IS NOT NULL))
);
-- One open set for each person.
CREATE UNIQUE INDEX spoken_sets_open_unique
  ON spoken_sets (user_id) WHERE status IN ('writing', 'ready', 'failed');
-- Query: how many sets this person sent in the last 24 hours.
CREATE INDEX spoken_sets_user_idx ON spoken_sets (user_id, created_at);
-- Query: sets past their time, for the upkeep run.
CREATE INDEX spoken_sets_created_idx ON spoken_sets (created_at);

CREATE TABLE spoken_answers (
  id             integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  spoken_set_id  integer NOT NULL REFERENCES spoken_sets (id),
  question       varchar(8) NOT NULL,
  -- The sound file. Empty for a typed answer, and as soon as the file is deleted.
  storage_key    varchar(200),
  content_type   varchar(100),
  seconds        smallint,
  -- What was typed, or what was heard. Empty text: nothing could be heard.
  body           varchar(6000),
  is_spoken      boolean NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT spoken_answers_question_unique UNIQUE (spoken_set_id, question),
  CONSTRAINT spoken_answers_question_valid
    CHECK (question IN ('now', 'better', 'before', 'tools', 'next')),
  CONSTRAINT spoken_answers_sound_fits CHECK (storage_key IS NULL OR is_spoken),
  CONSTRAINT spoken_answers_typed_fits CHECK (is_spoken OR body IS NOT NULL)
);
-- Query: sound files that are still there, for the upkeep run.
CREATE INDEX spoken_answers_sound_idx ON spoken_answers (created_at) WHERE storage_key IS NOT NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261229_0900_create_spoken_profiles.sql', now(), 'kaam-build@localhost');
