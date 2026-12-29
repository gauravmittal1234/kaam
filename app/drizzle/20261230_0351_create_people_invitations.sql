-- Migration: 20261230_0351_create_people_invitations
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Invitations from a hiring team to a person who chose to be found, and the talk after a yes
-- Rollback: DROP TABLE people_invitation_messages; DROP TABLE people_invitations;

CREATE TABLE people_invitations (
  id                  integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  company_id          integer NOT NULL REFERENCES companies (id),
  role_id             integer NOT NULL REFERENCES roles (id),
  candidate_user_id   integer NOT NULL REFERENCES users (id),
  invited_by_user_id  integer NOT NULL REFERENCES users (id),
  note                varchar(600) NOT NULL,
  status              varchar(10) NOT NULL DEFAULT 'waiting',
  answered_at         timestamptz,
  -- Written when they say yes, and only then: the name the team may read from there on.
  candidate_name      varchar(120),
  -- The candidate said something is wrong with it. Rolish staff look at it.
  report_reason       varchar(20),
  reported_at         timestamptz,
  report_settled_at   timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT people_invitations_status_valid
    CHECK (status IN ('waiting', 'accepted', 'declined', 'withdrawn')),
  CONSTRAINT people_invitations_name_after_yes
    CHECK ((status = 'accepted') = (candidate_name IS NOT NULL)),
  CONSTRAINT people_invitations_report_complete
    CHECK ((report_reason IS NULL) = (reported_at IS NULL)),
  CONSTRAINT people_invitations_report_reason_valid
    CHECK (report_reason IN ('not_real', 'rude', 'asks_money', 'knows_me', 'other')),
  CONSTRAINT people_invitations_once_per_role UNIQUE (role_id, candidate_user_id)
);
-- One at a time: nobody hears from the same company about three roles at once.
CREATE UNIQUE INDEX people_invitations_one_waiting
  ON people_invitations (company_id, candidate_user_id) WHERE status = 'waiting';
-- Query: a company's invitations, newest first; how many it sent today
CREATE INDEX people_invitations_company_idx ON people_invitations (company_id, created_at DESC);
-- Query: a candidate's own invitations
CREATE INDEX people_invitations_candidate_idx
  ON people_invitations (candidate_user_id, created_at DESC);
-- Query: reports nobody at Rolish has settled
CREATE INDEX people_invitations_reported_idx
  ON people_invitations (reported_at) WHERE reported_at IS NOT NULL AND report_settled_at IS NULL;

CREATE TABLE people_invitation_messages (
  id              integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  invitation_id   integer NOT NULL REFERENCES people_invitations (id),
  sender_user_id  integer NOT NULL REFERENCES users (id),
  sender_side     varchar(10) NOT NULL,
  body            varchar(4000) NOT NULL,
  seen_at         timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT people_invitation_messages_side_valid CHECK (sender_side IN ('candidate', 'hiring')),
  CONSTRAINT people_invitation_messages_not_blank CHECK (length(btrim(body)) > 0)
);
-- Query: one conversation in order; what is unread in it
CREATE INDEX people_invitation_messages_thread_idx
  ON people_invitation_messages (invitation_id, id);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0351_create_people_invitations.sql', now(), 'kaam-build@localhost');
