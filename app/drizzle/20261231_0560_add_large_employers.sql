-- Migration: 20261231_0560_add_large_employers
-- Author: rolish-build
-- Database: postgres/primary
-- Purpose: Read large employers' own careers sites, and choose jobs for a candidate without reading them all
-- Rollback: DROP TABLE board_stops; ALTER TABLE role_facts DROP COLUMN family, DROP COLUMN level, DROP COLUMN years_max; ALTER TABLE role_sync_runs DROP COLUMN on_board; ALTER TABLE role_locations DROP COLUMN apply_url; then, once no row uses the new kinds, restore the two provider checks from 20261231_0550.

ALTER TABLE companies DROP CONSTRAINT companies_board_provider_valid;
ALTER TABLE companies
  ADD CONSTRAINT companies_board_provider_valid
    CHECK (board_provider IN ('greenhouse', 'lever', 'ashby', 'smartrecruiters', 'successfactors',
      'oracle', 'workday', 'amazon', 'cognizant', 'keka'));

ALTER TABLE roles DROP CONSTRAINT roles_provider_valid;
ALTER TABLE roles
  ADD CONSTRAINT roles_provider_valid
    CHECK (provider IN ('greenhouse', 'lever', 'ashby', 'smartrecruiters', 'successfactors',
      'oracle', 'workday', 'amazon', 'cognizant', 'keka', 'manual', 'kaam', 'added', 'direct'));

-- The same job posted once for each place is one role. The posting for this place, when it is not
-- the role's own.
ALTER TABLE role_locations ADD COLUMN apply_url varchar(1000);

-- How many postings the board had in all, when only some were taken. NULL: all were.
ALTER TABLE role_sync_runs ADD COLUMN on_board integer;

-- Boards that told us to stay away. They are not asked again until somebody takes the row out.
CREATE TABLE board_stops (
  company_id integer PRIMARY KEY REFERENCES companies (id),
  board      varchar(130) NOT NULL,
  reason     varchar(500) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- What the title says, so that the jobs worth scoring for a candidate are chosen
-- here. NULL level: read by older rules, and read again within minutes.
ALTER TABLE role_facts
  ADD COLUMN family varchar(20),
  ADD COLUMN level smallint,
  -- The upper end, where the posting gives one.
  ADD COLUMN years_max smallint;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261231_0560_add_large_employers.sql', now(), 'rolish-build@localhost');
