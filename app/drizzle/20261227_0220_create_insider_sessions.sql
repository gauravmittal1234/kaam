-- Migration: 20261227_0220_create_insider_sessions
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Booked conversations between a candidate and an insider, feedback and reports
-- Rollback: DROP TABLE insider_reports; DROP TABLE insider_feedback; DROP TABLE insider_sessions;

CREATE TABLE insider_sessions (
  id                         integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  insider_profile_id         integer NOT NULL REFERENCES insider_profiles (id),
  insider_user_id            integer NOT NULL REFERENCES users (id),
  candidate_user_id          integer NOT NULL REFERENCES users (id),
  -- Where the insider worked when this was booked.
  company_id                 integer NOT NULL REFERENCES companies (id),
  minutes                    smallint NOT NULL,
  starts_at                  timestamptz NOT NULL,
  ends_at                    timestamptz NOT NULL,
  -- Fixed at booking: a later change of prices does not touch it.
  price_paise                integer NOT NULL,
  payout_paise               integer NOT NULL,
  status                     varchar(20) NOT NULL DEFAULT 'held',
  -- What the candidate wants to talk about. Untrusted text, read by the insider only.
  note                       varchar(1000) NOT NULL DEFAULT '',
  -- When the candidate agreed that this is a conversation, not a referral.
  candidate_agreed_at        timestamptz,
  hold_expires_at            timestamptz NOT NULL,
  -- Set before the payment service is asked, so a lost answer can be looked up.
  payment_started_at         timestamptz,
  charge_id                  varchar(120),
  -- When a hold that ran out was checked for a payment that arrived anyway.
  charge_checked_at          timestamptz,
  paid_at                    timestamptz,
  -- An https address from the insider. Shown to the candidate only near the time.
  meeting_link               varchar(500),
  move_count                 smallint NOT NULL DEFAULT 0,
  -- The insider asked the candidate to pick another time.
  move_requested_at          timestamptz,
  cancelled_by               varchar(10),
  candidate_says_absent_at   timestamptz,
  insider_says_absent_at     timestamptz,
  settled_at                 timestamptz,
  day_reminder_sent_at       timestamptz,
  hour_reminder_sent_at      timestamptz,
  created_at                 timestamptz NOT NULL DEFAULT now(),
  updated_at                 timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT insider_sessions_two_people CHECK (insider_user_id <> candidate_user_id),
  CONSTRAINT insider_sessions_length_fits CHECK (
    minutes > 0 AND ends_at = starts_at + make_interval(mins => minutes)),
  CONSTRAINT insider_sessions_money_valid CHECK (
    price_paise > 0 AND payout_paise BETWEEN 0 AND price_paise),
  CONSTRAINT insider_sessions_status_valid CHECK (status IN (
    'held', 'expired', 'confirmed', 'completed', 'cancelled', 'candidate_no_show', 'insider_no_show')),
  CONSTRAINT insider_sessions_cancelled_fits CHECK (
    (status = 'cancelled') = (cancelled_by IS NOT NULL)
    AND (cancelled_by IS NULL OR cancelled_by IN ('candidate', 'insider', 'rolish'))),
  CONSTRAINT insider_sessions_paid_fits CHECK (
    status IN ('held', 'expired') OR (paid_at IS NOT NULL AND candidate_agreed_at IS NOT NULL)),
  CONSTRAINT insider_sessions_settled_fits CHECK (
    (settled_at IS NULL) = (status IN ('held', 'expired', 'confirmed'))),
  -- No double booking, whatever the code does: while a session is held or confirmed, no
  -- other may overlap it for the same insider or the same candidate. A one-person integer
  -- range stands in for "=", which needs no extension. End times are open: 7:00 to 7:20
  -- and 7:20 to 7:40 do not overlap.
  CONSTRAINT insider_sessions_insider_free EXCLUDE USING gist (
    int4range(insider_user_id, insider_user_id, '[]') WITH &&,
    tstzrange(starts_at, ends_at) WITH &&) WHERE (status IN ('held', 'confirmed')),
  CONSTRAINT insider_sessions_candidate_free EXCLUDE USING gist (
    int4range(candidate_user_id, candidate_user_id, '[]') WITH &&,
    tstzrange(starts_at, ends_at) WITH &&) WHERE (status IN ('held', 'confirmed'))
);

-- Query: one person's sessions, on either side.
CREATE INDEX insider_sessions_candidate_idx ON insider_sessions (candidate_user_id, starts_at DESC);
CREATE INDEX insider_sessions_insider_idx ON insider_sessions (insider_user_id, starts_at DESC);
-- Query: the worker's look for holds to end, reminders to send and sessions to settle.
CREATE INDEX insider_sessions_live_idx ON insider_sessions (starts_at)
  WHERE status IN ('held', 'confirmed');

-- What the candidate thought. Private: read by Rolish only, never by the insider.
CREATE TABLE insider_feedback (
  id                  integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  insider_session_id  integer NOT NULL REFERENCES insider_sessions (id),
  rating              smallint NOT NULL,
  -- Was a referral offered or promised in return for money?
  referral_answer     varchar(20) NOT NULL,
  comment             varchar(1000) NOT NULL DEFAULT '',
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT insider_feedback_session_unique UNIQUE (insider_session_id),
  CONSTRAINT insider_feedback_rating_valid CHECK (rating BETWEEN 1 AND 5),
  CONSTRAINT insider_feedback_referral_valid CHECK (
    referral_answer IN ('not_mentioned', 'discussed_free', 'asked_for_money'))
);

-- A complaint by one person about the other. Read by Rolish only. While one is open on a
-- session, that session is not settled by itself.
CREATE TABLE insider_reports (
  id                  integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  reporter_user_id    integer NOT NULL REFERENCES users (id),
  about_user_id       integer NOT NULL REFERENCES users (id),
  -- Empty when an insider's page is reported by someone who has not booked.
  insider_session_id  integer REFERENCES insider_sessions (id),
  category            varchar(30) NOT NULL,
  -- The reporter's own words. Untrusted text.
  details             varchar(1000) NOT NULL DEFAULT '',
  resolved_at         timestamptz,
  resolution          varchar(20),
  -- A staff label, not a user of the app.
  resolved_by         varchar(80),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT insider_reports_two_people CHECK (reporter_user_id <> about_user_id),
  CONSTRAINT insider_reports_category_valid CHECK (category IN (
    'paid_referral', 'confidential', 'absence', 'conduct', 'impersonation', 'payment', 'other')),
  CONSTRAINT insider_reports_resolution_valid CHECK (
    resolution IS NULL OR resolution IN ('no_action', 'action_taken')),
  CONSTRAINT insider_reports_resolved_fits CHECK (
    (resolved_at IS NULL) = (resolution IS NULL) AND (resolved_at IS NULL) = (resolved_by IS NULL))
);

-- Query: the open queue, oldest first, and whether a session has an open report.
CREATE INDEX insider_reports_open_idx ON insider_reports (created_at) WHERE resolved_at IS NULL;
-- Query: how many reports one person made in the last 24 hours.
CREATE INDEX insider_reports_reporter_idx ON insider_reports (reporter_user_id, created_at);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0220_create_insider_sessions.sql', now(), 'kaam-build@localhost');
