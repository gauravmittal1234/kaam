-- Migration: 20261230_0540_create_apply_tasks
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Applications a person approved for Rolish to send, the sites they allowed it on, and answers to forms' own questions
-- Rollback: DROP TABLE form_answers; DROP TABLE apply_site_choices; DROP TABLE apply_tasks;

-- One approved application. It is sent in the person's own browser, never without their approval.
CREATE TABLE apply_tasks (
  id           integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id      integer NOT NULL REFERENCES users (id),
  role_id      integer NOT NULL REFERENCES roles (id) ON DELETE CASCADE,
  site         varchar(20) NOT NULL,
  url          varchar(1000) NOT NULL,
  state        varchar(12) NOT NULL,
  -- Why it needs the person, and the questions of the form that nobody has answered yet
  reason       varchar(12),
  questions    jsonb NOT NULL DEFAULT '[]',
  -- What they answered to such questions, for this application
  answers      jsonb NOT NULL DEFAULT '[]',
  -- A fingerprint of the resume and words they read and approved. Anything else is not sent.
  version      char(64) NOT NULL,
  approved_at  timestamptz NOT NULL,
  -- The connected browser that has it, and until when. No foreign key: browsers are cleared away.
  leased_by    integer,
  lease_until  timestamptz,
  tries        integer NOT NULL DEFAULT 0,
  -- Just before the last press. From here on it is never tried again by itself.
  submitted_at timestamptz,
  -- What the site itself said, or how else it ended
  proof        varchar(500),
  finished_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT apply_tasks_user_role_unique UNIQUE (user_id, role_id),
  CONSTRAINT apply_tasks_site_valid CHECK (site IN ('greenhouse', 'lever', 'ashby', 'naukri')),
  CONSTRAINT apply_tasks_state_valid CHECK (state IN
    ('approved', 'running', 'submitting', 'applied', 'needs_you', 'unconfirmed', 'stopped')),
  CONSTRAINT apply_tasks_reason_valid CHECK (reason IS NULL OR reason IN
    ('sign_in', 'captcha', 'question', 'changed_page', 'blocked')),
  CONSTRAINT apply_tasks_lease_whole CHECK
    ((state IN ('running', 'submitting')) = (leased_by IS NOT NULL AND lease_until IS NOT NULL))
);
-- One application at a time for one person, whatever the code does
CREATE UNIQUE INDEX apply_tasks_one_live_idx ON apply_tasks (user_id)
  WHERE state IN ('running', 'submitting');
-- Query: how many went to a site today
CREATE INDEX apply_tasks_submitted_idx ON apply_tasks (user_id, site, submitted_at)
  WHERE submitted_at IS NOT NULL;
-- The foreign key
CREATE INDEX apply_tasks_role_id_idx ON apply_tasks (role_id);

-- "Apply for me on this site", chosen after reading what the site's rules say.
CREATE TABLE apply_site_choices (
  id         integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id    integer NOT NULL REFERENCES users (id),
  site       varchar(20) NOT NULL,
  -- Which wording they read
  wording    varchar(20) NOT NULL,
  chosen_at  timestamptz NOT NULL,
  -- They turned it off, or the site said stop
  off_at     timestamptz,
  off_reason varchar(12),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT apply_site_choices_unique UNIQUE (user_id, site),
  CONSTRAINT apply_site_choices_site_valid
    CHECK (site IN ('greenhouse', 'lever', 'ashby', 'naukri')),
  CONSTRAINT apply_site_choices_off_whole CHECK ((off_at IS NULL) = (off_reason IS NULL)),
  CONSTRAINT apply_site_choices_off_reason_valid
    CHECK (off_reason IS NULL OR off_reason IN ('person', 'blocked'))
);

-- What a person answered to a question of a form, to be used again for the same question.
CREATE TABLE form_answers (
  id           integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id      integer NOT NULL REFERENCES users (id),
  -- The question in small letters without signs: how the same one is known again
  question_key varchar(300) NOT NULL,
  question     varchar(500) NOT NULL,
  answer       varchar(1000) NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT form_answers_user_question_unique UNIQUE (user_id, question_key)
);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0540_create_apply_tasks.sql', now(), 'kaam-build@localhost');
