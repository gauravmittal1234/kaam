-- Migration: 20261227_0500_create_staff
-- Author: rolish-build
-- Database: postgres/primary
-- Purpose: Rolish's own staff, their sessions, and a record of everything they do
-- Rollback: DROP TABLE staff_actions; DROP TABLE staff_sessions; DROP TABLE staff_members;

-- Apart from users on purpose: no sign-up, form or route writes here, and a user's session
-- can never be a staff session. Rows are added by `npm run staff`.
CREATE TABLE staff_members (
  id          integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  email       varchar(320) NOT NULL,
  name        varchar(80) NOT NULL,
  -- Set when access is taken away. Kept, because the record of actions names this row.
  removed_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT staff_members_email_unique UNIQUE (email),
  CONSTRAINT staff_members_email_lower CHECK (email = lower(email))
);

CREATE TABLE staff_sessions (
  id               integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  staff_member_id  integer NOT NULL REFERENCES staff_members (id),
  -- SHA-256 of the random session token, hex. The token lives only in the cookie.
  token_hash       char(64) NOT NULL,
  expires_at       timestamptz NOT NULL,
  revoked_at       timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT staff_sessions_token_hash_unique UNIQUE (token_hash)
);

-- Written before the work and closed after it, so an action that crashed still shows.
CREATE TABLE staff_actions (
  id               integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  staff_member_id  integer NOT NULL REFERENCES staff_members (id),
  action           varchar(60) NOT NULL,
  subject_type     varchar(40),
  subject_id       integer,
  -- Small choices such as a reason code or an amount. Never names, addresses or reported words.
  detail           jsonb NOT NULL DEFAULT '{}'::jsonb,
  outcome          varchar(10) NOT NULL DEFAULT 'started',
  finished_at      timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT staff_actions_outcome_valid CHECK (outcome IN ('started', 'done', 'refused', 'failed')),
  CONSTRAINT staff_actions_finished_fits CHECK ((outcome = 'started') = (finished_at IS NULL))
);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0500_create_staff.sql', now(), 'rolish-build@localhost');
