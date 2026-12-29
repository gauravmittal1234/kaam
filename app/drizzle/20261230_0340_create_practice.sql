-- Migration: 20261230_0340_create_practice
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Practice interviews: the questions asked, what was said in words, and what was made of it
-- Rollback: DROP TABLE practice_answers; DROP TABLE practice_sessions;

-- One practice interview. No recording is ever stored: sound is written down and let go within
-- the request that brings it.
CREATE TABLE practice_sessions (
  id integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users (id),
  -- NULL: general practice, with no interview behind it.
  prep_id integer REFERENCES interview_preps (id),
  -- What it was practice for, as it was then. NULL: general practice.
  company_name varchar(200),
  role_title varchar(300),
  kind varchar(20) NOT NULL CHECK (kind IN ('recruiter', 'hiring_manager', 'skills', 'mixed')),
  is_voice boolean NOT NULL,
  status varchar(20) NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'reviewing', 'ready', 'failed')),
  -- How often it was read by the AI, first time included.
  read_count smallint NOT NULL DEFAULT 0 CHECK (read_count >= 0),
  finished_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Query: a person's own sessions, newest first, and how many began in the last day
CREATE INDEX idx_practice_sessions_user_id_created_at
  ON practice_sessions (user_id, created_at DESC);
-- Query: the practice of one preparation
CREATE INDEX idx_practice_sessions_prep_id ON practice_sessions (prep_id) WHERE prep_id IS NOT NULL;

-- One question of a session and its answer. A follow-up question is a row of its own.
CREATE TABLE practice_answers (
  id integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  practice_session_id integer NOT NULL REFERENCES practice_sessions (id),
  position smallint NOT NULL CHECK (position BETWEEN 1 AND 20),
  -- True: the short question that came after the answer at the same position.
  is_follow_up boolean NOT NULL DEFAULT false,
  question varchar(1300) NOT NULL,
  question_kind varchar(20) NOT NULL
    CHECK (question_kind IN ('intro', 'cv', 'role', 'company', 'behaviour', 'tough', 'logistics')),
  -- Which question of the bank or the preparation it was, so that the next session brings others.
  question_key varchar(80) NOT NULL,
  -- What the person may peek at while answering: lines of their own preparation or resume.
  notes jsonb NOT NULL DEFAULT '[]'::jsonb,
  status varchar(20) NOT NULL DEFAULT 'waiting'
    CHECK (status IN ('waiting', 'answered', 'skipped', 'deleted')),
  -- What they said or typed. NULL: not answered, or deleted by them.
  body text,
  is_spoken boolean NOT NULL DEFAULT false,
  seconds smallint CHECK (seconds BETWEEN 0 AND 600),
  is_corrected boolean NOT NULL DEFAULT false,
  -- What the AI made of it, already checked against the words. NULL: not read yet.
  review jsonb,
  answered_at timestamptz,
  -- Set when the question was answered again: the row after it is the one that counts.
  replaced_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Query: the answers of a session in order. One row counts for each question at a time.
CREATE UNIQUE INDEX uq_practice_answers_current
  ON practice_answers (practice_session_id, position, is_follow_up) WHERE replaced_at IS NULL;
-- Query: every try at the questions of a session
CREATE INDEX idx_practice_answers_session_id ON practice_answers (practice_session_id);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0340_create_practice.sql', now(), 'kaam-build@localhost');
