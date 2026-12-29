-- Migration: 20261230_0331_create_job_searches
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Searches a candidate keeps, and the email about what is new in them
-- Rollback: DROP TABLE job_mail_days; DROP TABLE job_mail_settings; DROP TABLE job_searches;

-- Deleted outright, by its owner or with the account.
CREATE TABLE job_searches (
  id             integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id        integer NOT NULL REFERENCES users (id),
  name           varchar(80) NOT NULL,
  -- The filters as the address of All jobs holds them. They describe jobs, never the person.
  query          varchar(2000) NOT NULL,
  email          varchar(10) NOT NULL DEFAULT 'off',
  is_paused      boolean NOT NULL DEFAULT false,
  -- Jobs first seen after this are new to them.
  last_looked_at timestamptz NOT NULL,
  -- Jobs first seen after this have not been in an email.
  mailed_through timestamptz NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT job_searches_email_valid CHECK (email IN ('off', 'daily', 'weekly'))
);
-- Query: one person's searches.
CREATE INDEX job_searches_user_idx ON job_searches (user_id);
-- Query: searches with an email due.
CREATE INDEX job_searches_due_idx ON job_searches (mailed_through)
  WHERE email <> 'off' AND NOT is_paused;

-- One row for a person who ever asked for an email about jobs or a company they follow.
CREATE TABLE job_mail_settings (
  user_id               integer PRIMARY KEY REFERENCES users (id),
  follow_email          varchar(10) NOT NULL DEFAULT 'off',
  follow_mailed_through timestamptz NOT NULL,
  -- In the link that turns every one of these emails off with one press.
  stop_token            varchar(43) NOT NULL,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT job_mail_settings_follow_valid CHECK (follow_email IN ('off', 'daily', 'weekly')),
  CONSTRAINT job_mail_settings_token_unique UNIQUE (stop_token)
);

-- Taken before an email is handed over: one a day for a person, however often the run repeats.
CREATE TABLE job_mail_days (
  user_id    integer NOT NULL REFERENCES users (id),
  day        date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day)
);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0331_create_job_searches.sql', now(), 'kaam-build@localhost');
