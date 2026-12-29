-- Migration: 20261230_0341_create_debriefs
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: What a candidate writes down after an interview, and what was promised in it
-- Rollback: DROP TABLE debrief_promises; DROP TABLE debriefs;

-- One interview, in the candidate's own words. Nobody else ever sees it.
CREATE TABLE debriefs (
  id integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users (id),
  -- NULL: an interview that is not on Rolish. The words below stay when the record goes.
  interview_id integer REFERENCES interviews (id) ON DELETE SET NULL,
  pitch_id integer REFERENCES pitches (id) ON DELETE SET NULL,
  company_name varchar(200) NOT NULL,
  role_title varchar(300) NOT NULL,
  held_on date NOT NULL,
  -- Who they spoke with, as they typed it.
  met varchar(200) NOT NULL DEFAULT '',
  -- [{ "text": "...", "went": "well" | "fine" | "badly" }]
  questions jsonb NOT NULL DEFAULT '[]'::jsonb,
  went_well varchar(2000) NOT NULL DEFAULT '',
  would_change varchar(2000) NOT NULL DEFAULT '',
  learned varchar(2000) NOT NULL DEFAULT '',
  -- Something they said that belongs in the thank-you mail.
  liked varchar(300) NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Query: a person's own notes, newest interview first
CREATE INDEX idx_debriefs_user_id_held_on ON debriefs (user_id, held_on DESC, id DESC);
-- One note for one interview
CREATE UNIQUE INDEX uq_debriefs_interview_id ON debriefs (interview_id) WHERE interview_id IS NOT NULL;
CREATE INDEX idx_debriefs_pitch_id ON debriefs (pitch_id) WHERE pitch_id IS NOT NULL;

-- Something one side said it would do.
CREATE TABLE debrief_promises (
  id integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  debrief_id integer NOT NULL REFERENCES debriefs (id) ON DELETE CASCADE,
  -- True: the candidate promised it. False: the company did.
  is_mine boolean NOT NULL,
  what varchar(200) NOT NULL,
  due_on date,
  done_at timestamptz,
  -- When the one email about it was handed over. NULL: not yet.
  emailed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_debrief_promises_debrief_id ON debrief_promises (debrief_id);
-- Query: what is due and not done
CREATE INDEX idx_debrief_promises_due_on ON debrief_promises (due_on)
  WHERE done_at IS NULL AND due_on IS NOT NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0341_create_debriefs.sql', now(), 'kaam-build@localhost');
