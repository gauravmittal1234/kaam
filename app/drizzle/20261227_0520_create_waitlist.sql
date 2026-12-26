-- Migration: 20261227_0520_create_waitlist
-- Author: rolish-build
-- Database: postgres/primary
-- Purpose: Early-access list from the public website, with the evidence of consent
-- Rollback: DROP TABLE waitlist_requests; DROP TABLE waitlist_entries;

-- Rows here are really deleted: when the person leaves, when the link in the email was not
-- used in time, and a year after joining. That is the promise in the notice.
CREATE TABLE waitlist_entries (
  id                   integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  email                varchar(320) NOT NULL,
  name                 varchar(120) NOT NULL,
  kind                 varchar(20) NOT NULL,
  -- The role wanted, or the company. Untrusted text.
  wanted               varchar(120),
  -- Evidence of consent: which notice was shown, by whom, and when the box was ticked.
  notice_version       varchar(40) NOT NULL,
  notice_legal_name    varchar(200),
  consented_at         timestamptz NOT NULL,
  -- SHA-256 of the token in the newest confirm email. NULL until that email is written.
  confirm_token_hash   char(64),
  confirm_expires_at   timestamptz NOT NULL,
  -- Set by a button press on the page the email opens, never by opening it.
  confirmed_at         timestamptz,
  -- SHA-256 of the token in the "leave the list" link.
  leave_token_hash     char(64),
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT waitlist_entries_email_unique UNIQUE (email),
  CONSTRAINT waitlist_entries_email_lower CHECK (email = lower(email)),
  CONSTRAINT waitlist_entries_kind_valid CHECK (kind IN ('candidate', 'hiring', 'insider')),
  CONSTRAINT waitlist_entries_confirm_token_unique UNIQUE (confirm_token_hash),
  CONSTRAINT waitlist_entries_leave_token_unique UNIQUE (leave_token_hash)
);

-- One row per request, for the limits only. Addresses are keyed hashes; rows last two days.
CREATE TABLE waitlist_requests (
  id          integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  email_hash  char(64) NOT NULL,
  ip_hash     char(64),
  -- Whether this request was allowed an email.
  has_mail    boolean NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Query: how many requests this address, this network and everybody made lately.
CREATE INDEX waitlist_requests_created_idx ON waitlist_requests (created_at);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0520_create_waitlist.sql', now(), 'rolish-build@localhost');
