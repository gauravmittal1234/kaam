-- Migration: 20261227_0420_create_notetaker_notes
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Transcript lines and summary points of recorded interviews
-- Rollback: DROP TABLE notetaker_points; DROP TABLE notetaker_segments;

-- What was said. Untrusted text: shown escaped, and only ever data in an AI prompt.
CREATE TABLE notetaker_segments (
  id                    integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  notetaker_session_id  integer NOT NULL REFERENCES notetaker_sessions (id) ON DELETE CASCADE,
  notetaker_chunk_id    integer NOT NULL REFERENCES notetaker_chunks (id) ON DELETE CASCADE,
  track                 varchar(3) NOT NULL,
  -- From the start of the recording.
  start_ms              integer NOT NULL,
  end_ms                integer NOT NULL,
  text                  text NOT NULL,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notetaker_segments_track_valid CHECK (track IN ('tab', 'mic')),
  CONSTRAINT notetaker_segments_time_valid CHECK (start_ms >= 0 AND end_ms >= start_ms)
);
-- Query: one recording's transcript in order.
CREATE INDEX notetaker_segments_session_idx ON notetaker_segments (notetaker_session_id, start_ms);

-- The AI's notes. Each carries words that were found in the transcript, and when.
CREATE TABLE notetaker_points (
  id                    integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  notetaker_session_id  integer NOT NULL REFERENCES notetaker_sessions (id) ON DELETE CASCADE,
  kind                  varchar(20) NOT NULL,
  position              smallint NOT NULL,
  text                  varchar(600) NOT NULL,
  quote                 varchar(600) NOT NULL,
  quote_at_ms           integer NOT NULL,
  -- For a question: what the candidate answered, when that was found too.
  answer_text           varchar(600),
  answer_quote          varchar(600),
  answer_at_ms          integer,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notetaker_points_place_unique UNIQUE (notetaker_session_id, kind, position),
  CONSTRAINT notetaker_points_kind_valid CHECK (
    kind IN ('question', 'answer', 'role', 'team', 'next_step', 'follow_up', 'practice')),
  CONSTRAINT notetaker_points_answer_fits CHECK (
    (answer_text IS NULL) = (answer_quote IS NULL) AND (answer_text IS NULL) = (answer_at_ms IS NULL)
    AND (answer_text IS NULL OR kind = 'question'))
);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0420_create_notetaker_notes.sql', now(), 'kaam-build@localhost');
