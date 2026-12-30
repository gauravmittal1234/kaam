-- Migration: 20261230_0500_create_plan_wishes
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Who asked to be told when a pass can be bought, while payments are not open yet
-- Rollback: DROP TABLE plan_wishes;

CREATE TABLE plan_wishes (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- Who asked, and who is written to.
  user_id     integer NOT NULL REFERENCES users (id),
  -- The team it is for. NULL: a candidate, for themself.
  company_id  integer REFERENCES companies (id),
  -- The key of a plan in modules/plans/plans.ts, "candidate-30".
  plan        varchar(40) NOT NULL,
  wished_at   timestamptz NOT NULL,
  -- When we wrote that passes are on sale. NULL: not yet.
  told_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- One for each owner and plan: the person, or the whole team.
CREATE UNIQUE INDEX plan_wishes_person_once ON plan_wishes (user_id, plan) WHERE company_id IS NULL;
CREATE UNIQUE INDEX plan_wishes_team_once ON plan_wishes (company_id, plan) WHERE company_id IS NOT NULL;
-- Query: who is still to be told
CREATE INDEX plan_wishes_waiting_idx ON plan_wishes (user_id) WHERE told_at IS NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0500_create_plan_wishes.sql', now(), 'kaam-build@localhost');
