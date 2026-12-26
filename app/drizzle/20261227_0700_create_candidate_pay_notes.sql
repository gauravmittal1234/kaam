-- Migration: 20261227_0700_create_candidate_pay_notes
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Pay figures a candidate found themselves and typed in for a role; private to them
-- Rollback: DROP TABLE candidate_pay_notes;

-- Never shown to anyone else, never counted into the range other candidates see, never
-- given to the AI. The hiring side has no query on this table.
CREATE TABLE candidate_pay_notes (
  id         integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id    integer NOT NULL REFERENCES users (id),
  role_id    integer NOT NULL REFERENCES roles (id),
  -- Whole rupees for one pay_period.
  amount_min integer NOT NULL,
  amount_max integer NOT NULL,
  pay_period varchar(10) NOT NULL,
  -- Where the candidate says they found it, in their own words.
  source     varchar(200) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CONSTRAINT candidate_pay_notes_amounts_valid
    CHECK (amount_min > 0 AND amount_min <= amount_max),
  CONSTRAINT candidate_pay_notes_period_valid
    CHECK (pay_period IN ('year', 'month', 'day', 'project'))
);

-- Query: one candidate's own figures for one role, oldest first.
CREATE INDEX candidate_pay_notes_user_role_idx ON candidate_pay_notes (user_id, role_id)
  WHERE deleted_at IS NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0700_create_candidate_pay_notes.sql', now(), 'kaam-build@localhost');
