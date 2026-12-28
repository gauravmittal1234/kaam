-- Migration: 20261229_0730_create_reminders
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: "Remind me" on an application: a day, an optional note, one short email
-- Rollback: DROP TABLE reminders;

CREATE TABLE reminders (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id       integer NOT NULL REFERENCES users (id),
  pitch_id      integer NOT NULL REFERENCES pitches (id),
  -- Set for "a day before the interview": the reminder moves when the interview does.
  interview_id  integer REFERENCES interviews (id) ON DELETE SET NULL,
  remind_at     timestamptz NOT NULL,
  note          varchar(200),
  -- Set before the email is handed over, and taken back only when it surely did not leave.
  emailed_at    timestamptz,
  -- Done by the candidate, or cleared because the application or the interview is over.
  done_at       timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
-- One open reminder for an application.
CREATE UNIQUE INDEX reminders_open_key ON reminders (user_id, pitch_id) WHERE done_at IS NULL;
CREATE INDEX reminders_due_idx ON reminders (remind_at) WHERE done_at IS NULL AND emailed_at IS NULL;
CREATE INDEX reminders_pitch_id_idx ON reminders (pitch_id);
CREATE INDEX reminders_interview_id_idx ON reminders (interview_id) WHERE interview_id IS NOT NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261229_0730_create_reminders.sql', now(), 'kaam-build@localhost');
