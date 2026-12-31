-- Migration: 20261231_1440_company_former_names
-- Author: rolish-build
-- Database: postgres/primary
-- Purpose: What an approved company was called before its team changed it: staff compare, and applicants read the name they knew
-- Rollback: DROP TABLE company_former_names; DROP INDEX hiring_profiles_mailbox_idx;

CREATE TABLE company_former_names (
  id             integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  company_id     integer NOT NULL REFERENCES companies (id),
  name           varchar(200) NOT NULL,
  website_domain varchar(255),
  -- Until when it was this. The row is written only for what Rolish had approved.
  replaced_at    timestamptz NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

-- Queries: the newest one of a company; those of the last 90 days.
CREATE INDEX company_former_names_company_idx ON company_former_names (company_id, id);

-- Query: is this mailbox in use, whatever stands after a plus. The same rule as `mailboxOf`.
CREATE INDEX hiring_profiles_mailbox_idx
  ON hiring_profiles (regexp_replace(work_email, '^([^+@]+)[+][^@]*@', '\1@'))
  WHERE work_email IS NOT NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261231_1440_company_former_names.sql', now(), 'rolish-build@localhost');
