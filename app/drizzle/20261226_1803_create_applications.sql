-- Migration: 20261226_1803_create_applications
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: What a candidate chose to send to a company, the hiring pipeline, private notes and messages
-- Rollback: DROP TABLE application_messages; DROP TABLE application_notes; DROP TABLE application_events; DROP TABLE applications;

-- One per pitch that reached a company on Kaam. It is a copy, taken at that moment, of
-- exactly what the candidate approved: their name, the email text, the case study, the
-- tailored resume and (if included) the voice intro. Nothing else about the candidate is
-- here, and hiring-side code reads candidates from this table only. In particular there
-- is no figure for what a candidate earns or asks for, and there must never be one.
CREATE TABLE applications (
  id                integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  role_id           integer NOT NULL REFERENCES roles (id),
  company_id        integer NOT NULL REFERENCES companies (id),
  candidate_user_id integer NOT NULL REFERENCES users (id),
  pitch_id          integer NOT NULL REFERENCES pitches (id),
  -- pitch_email: the candidate emailed a pitch for this role. kaam_apply: they pressed
  -- "Apply through Kaam", and no email was sent.
  source            varchar(12) NOT NULL,
  stage             varchar(20) NOT NULL DEFAULT 'new',
  stage_changed_at  timestamptz NOT NULL DEFAULT now(),
  candidate_name    varchar(120) NOT NULL,
  -- Untrusted text written by or for the candidate. Shown escaped.
  email_subject     varchar(300) NOT NULL,
  email_body        text NOT NULL,
  case_study_title  varchar(200),
  case_study_body   text NOT NULL,
  resume_body       text NOT NULL,
  voice_intro_id    integer REFERENCES voice_intros (id),
  -- SHA-256 over exactly what the candidate approved.
  content_hash      char(64) NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT applications_pitch_unique UNIQUE (pitch_id),
  CONSTRAINT applications_candidate_role_unique UNIQUE (candidate_user_id, role_id),
  CONSTRAINT applications_source_valid CHECK (source IN ('pitch_email', 'kaam_apply')),
  CONSTRAINT applications_stage_valid CHECK (
    stage IN ('new', 'shortlisted', 'interview', 'offer', 'hired', 'not_moving_forward'))
);

-- Query: one role's applications by stage; a company's counts by role and stage.
CREATE INDEX applications_company_role_idx ON applications (company_id, role_id, stage);
-- Query: a candidate's own applications (tracker and messages).
CREATE INDEX applications_candidate_idx ON applications (candidate_user_id);

-- What the candidate is shown about their application. Append-only, so no updated_at.
-- A stage is recorded here only when the candidate should know of it. Never a note.
CREATE TABLE application_events (
  id             integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  application_id integer NOT NULL REFERENCES applications (id),
  kind           varchar(16) NOT NULL,
  stage          varchar(20),
  occurred_at    timestamptz NOT NULL DEFAULT now(),
  created_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT application_events_kind_valid CHECK (kind IN ('received', 'stage_changed')),
  CONSTRAINT application_events_stage_fits CHECK ((kind = 'stage_changed') = (stage IS NOT NULL)),
  CONSTRAINT application_events_stage_valid CHECK (
    stage IN ('shortlisted', 'interview', 'offer', 'hired', 'not_moving_forward'))
);

-- Query: one application's timeline, oldest first.
CREATE INDEX application_events_application_idx ON application_events (application_id, id);

-- Private to verified hiring users of the application's company. No candidate-side query
-- reads this table.
CREATE TABLE application_notes (
  id             integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  application_id integer NOT NULL REFERENCES applications (id),
  author_user_id integer NOT NULL REFERENCES users (id),
  body           varchar(4000) NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  deleted_at     timestamptz
);

-- Query: one application's notes, oldest first.
CREATE INDEX application_notes_application_idx ON application_notes (application_id, id);

-- The thread between the hiring team and the candidate, kept in Kaam. No email is sent
-- for either side. Untrusted text both ways: shown escaped.
CREATE TABLE application_messages (
  id             integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  application_id integer NOT NULL REFERENCES applications (id),
  sender_user_id integer NOT NULL REFERENCES users (id),
  sender_side    varchar(10) NOT NULL,
  body           varchar(4000) NOT NULL,
  -- When the other side first opened the thread after this arrived.
  seen_at        timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT application_messages_side_valid CHECK (sender_side IN ('hiring', 'candidate'))
);

-- Query: one application's thread, oldest first.
CREATE INDEX application_messages_application_idx ON application_messages (application_id, id);
-- Query: how many messages one person sent in the last 24 hours.
CREATE INDEX application_messages_sender_idx ON application_messages (sender_user_id, created_at);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261226_1803_create_applications.sql', now(), 'kaam-build@localhost');
