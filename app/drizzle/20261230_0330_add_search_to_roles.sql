-- Migration: 20261230_0330_add_search_to_roles
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Search inside every open posting, and what fixed rules read in each one
-- Rollback: DROP TABLE role_facts; DROP INDEX roles_search_idx; DROP INDEX roles_updated_idx; ALTER TABLE roles DROP COLUMN search_vector;

-- Written by the database itself, so no code that stores a role has to know about it.
ALTER TABLE roles
  ADD COLUMN search_vector tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('english'::regconfig, title), 'A')
    || setweight(to_tsvector('english'::regconfig, coalesce(department, '')), 'B')
    || setweight(to_tsvector('english'::regconfig, description_text), 'D')
  ) STORED;

-- Query: words anywhere in a posting, on All jobs.
CREATE INDEX roles_search_idx ON roles USING gin (search_vector);
-- Query: has any role changed since the list of open jobs was last read.
CREATE INDEX roles_updated_idx ON roles (updated_at);

-- One row for a posting: the kind of work, the level, the years and the skills it names, found
-- by fixed rules. Worked out again when the posting's text or the rules change.
CREATE TABLE role_facts (
  role_id      integer PRIMARY KEY REFERENCES roles (id),
  -- The posting this was read from, and which edition of the rules read it.
  content_hash char(64) NOT NULL,
  rules        smallint NOT NULL,
  -- The least years of experience it asks for. NULL: it does not say.
  years_min    smallint,
  -- Common skills it names, each in one spelling.
  skills       text[] NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT role_facts_years_range CHECK (years_min BETWEEN 0 AND 40)
);
-- Query: has any reading changed since the list of open jobs was last read.
CREATE INDEX role_facts_updated_idx ON role_facts (updated_at);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0330_add_search_to_roles.sql', now(), 'kaam-build@localhost');
