-- Migration: 20261227_1130_create_removed_company_people
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: People staff stopped from acting for a company, so that the same person or mailbox cannot simply check again
-- Rollback: DROP TABLE removed_company_people;

CREATE TABLE removed_company_people (
  id              integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  company_id      integer NOT NULL REFERENCES companies (id),
  user_id         integer NOT NULL REFERENCES users (id),
  -- Keyed hash of the work email they had checked. The address itself is not kept.
  work_email_hash char(64),
  removed_by      varchar(60) NOT NULL,
  -- Set when staff let the person back.
  lifted_at       timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX removed_company_people_active_unique
  ON removed_company_people (company_id, user_id) WHERE lifted_at IS NULL;
CREATE INDEX removed_company_people_user_id_idx ON removed_company_people (user_id);
CREATE INDEX removed_company_people_work_email_hash_idx
  ON removed_company_people (work_email_hash) WHERE lifted_at IS NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_1130_create_removed_company_people.sql', now(), 'kaam-build@localhost');
