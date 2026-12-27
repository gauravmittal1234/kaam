-- Migration: 20261228_0200_create_hiring_decision_notices
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Tell a hiring person once, by email, what Rolish decided about their company
-- Rollback: DROP TABLE hiring_decision_notices;

-- One row per person and decision, written in the same transaction as the decision. The job
-- that sends it sets sent_at first, so no try after that sends the same email again.
CREATE TABLE hiring_decision_notices (
  id               integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id          integer NOT NULL REFERENCES users (id),
  -- Exactly one of these: a company that waited for review, or a held company name.
  company_id       integer REFERENCES companies (id),
  held_company_id  integer REFERENCES held_companies (id),
  decision         varchar(20) NOT NULL,
  sent_at          timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT hiring_decision_notices_decision_valid CHECK (
    (company_id IS NOT NULL AND held_company_id IS NULL AND decision IN ('approved', 'on_hold'))
    OR (company_id IS NULL AND held_company_id IS NOT NULL
      AND decision IN ('attached', 'created', 'refused'))
  ),
  CONSTRAINT hiring_decision_notices_company_unique UNIQUE (user_id, company_id, decision),
  CONSTRAINT hiring_decision_notices_held_unique UNIQUE (user_id, held_company_id, decision)
);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261228_0200_create_hiring_decision_notices.sql', now(), 'kaam-build@localhost');
