-- Migration: 20261230_0401_create_role_shares
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: A link to a posted role for each team member, and how many people came and applied through it
-- Rollback: DROP TABLE role_share_arrivals; DROP TABLE role_share_visits; DROP TABLE role_shares

-- One link for each role and team member: /j/<code>.
CREATE TABLE role_shares (
  id          integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  role_id     integer NOT NULL REFERENCES roles (id),
  company_id  integer NOT NULL REFERENCES companies (id),
  -- NULL once they deleted their account: the link is out in the world and still leads to the role.
  user_id     integer REFERENCES users (id),
  code        varchar(24) NOT NULL,
  -- The first time they copied it or went to LinkedIn with it.
  shared_at   timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT role_shares_code_unique UNIQUE (code),
  CONSTRAINT role_shares_code_long CHECK (char_length(code) >= 12)
);
-- Query: the links of one role, by team member
CREATE UNIQUE INDEX role_shares_once ON role_shares (role_id, user_id);
-- Query: blank by person (account deletion)
CREATE INDEX role_shares_user_idx ON role_shares (user_id);

-- One browser that opened the link. A time and nothing else.
CREATE TABLE role_share_visits (
  id          integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  share_id    integer NOT NULL REFERENCES role_shares (id),
  visited_at  timestamptz NOT NULL
);
-- Query: count the visits of a link, also of the last day
CREATE INDEX role_share_visits_share_idx ON role_share_visits (share_id, visited_at DESC);

-- A candidate who signed in after opening it. The team is given numbers, never this row.
CREATE TABLE role_share_arrivals (
  id                 integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  share_id           integer NOT NULL REFERENCES role_shares (id),
  -- Copied, so that a person counts for one link of a role: the first they came by.
  role_id            integer NOT NULL REFERENCES roles (id),
  -- NULL once they deleted their account.
  candidate_user_id  integer REFERENCES users (id),
  arrived_at         timestamptz NOT NULL,
  -- When they applied for the role, by any way that reached the team.
  applied_at         timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
-- Query: one row for each candidate and role; the rows of one candidate
CREATE UNIQUE INDEX role_share_arrivals_once ON role_share_arrivals (candidate_user_id, role_id);
-- Query: count by link
CREATE INDEX role_share_arrivals_share_idx ON role_share_arrivals (share_id);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0401_create_role_shares.sql', now(), 'kaam-build@localhost');
