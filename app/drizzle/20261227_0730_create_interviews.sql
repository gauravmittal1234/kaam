-- Migration: 20261227_0730_create_interviews
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Interviews arranged on Rolish, the times offered for them, and ones a candidate typed in
-- Rollback: DROP TABLE interview_slots; DROP TABLE interviews;

CREATE TABLE interviews (
  id                  integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  -- 'rolish': proposed by a hiring team here. 'outside': the candidate's own record,
  -- which no hiring user can read.
  source              varchar(10) NOT NULL,
  candidate_user_id   integer NOT NULL REFERENCES users (id),
  application_id      integer REFERENCES applications (id),
  company_id          integer REFERENCES companies (id),
  organiser_user_id   integer REFERENCES users (id),
  pitch_id            integer REFERENCES pitches (id),
  company_name        varchar(200) NOT NULL,
  role_title          varchar(300) NOT NULL,
  -- 'change_asked': the candidate asked for other times and nothing is booked.
  status              varchar(14) NOT NULL,
  format              varchar(10) NOT NULL,
  -- A link, a phone number or an address. Empty: not given yet.
  place               varchar(500) NOT NULL DEFAULT '',
  attendees           varchar(500) NOT NULL DEFAULT '',
  note                varchar(1000) NOT NULL DEFAULT '',
  duration_minutes    smallint NOT NULL,
  -- Which set of offered times is current.
  round               smallint NOT NULL DEFAULT 1,
  -- Goes up with every change a calendar should notice (RFC 5545 SEQUENCE).
  sequence            smallint NOT NULL DEFAULT 0,
  starts_at           timestamptz,
  ends_at             timestamptz,
  booked_at           timestamptz,
  change_note         varchar(500) NOT NULL DEFAULT '',
  cancelled_by        varchar(10),
  reminded_day_at     timestamptz,
  reminded_hour_at    timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  deleted_at          timestamptz,
  CONSTRAINT interviews_source_valid CHECK (
    (source = 'rolish' AND application_id IS NOT NULL AND company_id IS NOT NULL
       AND organiser_user_id IS NOT NULL AND pitch_id IS NOT NULL)
    OR (source = 'outside' AND application_id IS NULL AND company_id IS NULL
       AND organiser_user_id IS NULL)),
  CONSTRAINT interviews_status_valid CHECK (
    status IN ('proposed', 'change_asked', 'booked', 'cancelled')),
  CONSTRAINT interviews_format_valid CHECK (format IN ('video', 'phone', 'onsite')),
  CONSTRAINT interviews_length_valid CHECK (duration_minutes BETWEEN 5 AND 600),
  CONSTRAINT interviews_time_fits CHECK (
    (starts_at IS NULL) = (ends_at IS NULL)
    AND (starts_at IS NULL OR ends_at = starts_at + make_interval(mins => duration_minutes))
    AND (status <> 'booked' OR (starts_at IS NOT NULL AND booked_at IS NOT NULL))
    AND (status NOT IN ('proposed', 'change_asked') OR starts_at IS NULL)),
  CONSTRAINT interviews_cancelled_fits CHECK (
    (status = 'cancelled') = (cancelled_by IS NOT NULL)
    AND (cancelled_by IS NULL OR cancelled_by IN ('hiring', 'candidate'))),
  -- No double booking, whatever the code does. A one-person integer range stands in for
  -- "=", which needs no extension. End times are open: 3:00 to 3:30 and 3:30 to 4:00 fit.
  CONSTRAINT interviews_organiser_free EXCLUDE USING gist (
    int4range(organiser_user_id, organiser_user_id, '[]') WITH &&,
    tstzrange(starts_at, ends_at) WITH &&) WHERE (status = 'booked' AND source = 'rolish'),
  CONSTRAINT interviews_candidate_free EXCLUDE USING gist (
    int4range(candidate_user_id, candidate_user_id, '[]') WITH &&,
    tstzrange(starts_at, ends_at) WITH &&) WHERE (status = 'booked' AND source = 'rolish')
);

-- One open question at a time: the next interview is proposed after this one is settled.
CREATE UNIQUE INDEX interviews_one_open_idx ON interviews (application_id)
  WHERE status IN ('proposed', 'change_asked');
-- Query: the interviews of one application, for the hiring team and the candidate.
CREATE INDEX interviews_application_idx ON interviews (application_id)
  WHERE application_id IS NOT NULL;
-- Query: one candidate's interviews, by time; also the list the notetaker reads.
CREATE INDEX interviews_candidate_idx ON interviews (candidate_user_id, starts_at)
  WHERE deleted_at IS NULL;
-- Query: one company's booked interviews that are coming up.
CREATE INDEX interviews_company_booked_idx ON interviews (company_id, starts_at)
  WHERE status = 'booked' AND source = 'rolish';
-- Query: the worker's look for reminders to send.
CREATE INDEX interviews_reminders_idx ON interviews (starts_at)
  WHERE status = 'booked' AND deleted_at IS NULL AND reminded_hour_at IS NULL;

CREATE TABLE interview_slots (
  id            integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  interview_id  integer NOT NULL REFERENCES interviews (id),
  -- Times of an earlier round stay as a record and can no longer be accepted.
  round         smallint NOT NULL,
  starts_at     timestamptz NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  -- Query: the times on offer in the current round, earliest first.
  CONSTRAINT interview_slots_once UNIQUE (interview_id, round, starts_at)
);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0730_create_interviews.sql', now(), 'kaam-build@localhost');
