-- Migration: 20261230_0342_create_pitch_doors
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: One pitch in the shape of each place it is sent to: the candidate's own changes, and AI runs
-- Rollback: DROP TABLE pitch_door_runs; DROP TABLE pitch_doors;

-- Only what differs from the words made by rule out of the checked pitch: nothing is stored
-- until the candidate changes a text or asks for a shorter one.
CREATE TABLE pitch_doors (
  id integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users (id),
  pitch_id integer NOT NULL REFERENCES pitches (id) ON DELETE CASCADE,
  -- 'note', 'message', 'whatsapp', 'letter', or 'form:' and the question
  door varchar(30) NOT NULL,
  body text NOT NULL CHECK (length(body) <= 6000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_pitch_doors_pitch_id_door UNIQUE (pitch_id, door)
);
CREATE INDEX idx_pitch_doors_user_id ON pitch_doors (user_id);

-- One row for each time the AI was asked to shorten: bounds what a person can spend in a day.
CREATE TABLE pitch_door_runs (
  id integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now()
);
-- Query: runs of a person in the last 24 hours
CREATE INDEX idx_pitch_door_runs_user_id_created_at ON pitch_door_runs (user_id, created_at);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0342_create_pitch_doors.sql', now(), 'kaam-build@localhost');
