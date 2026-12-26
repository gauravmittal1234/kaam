-- Migration: 20261226_1802_create_posted_roles
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: What a hiring user typed for a role posted on Kaam (the roles row is what candidates read)
-- Rollback: DROP TABLE posted_role_skills; DROP TABLE posted_roles;

-- One per role with provider 'kaam'. The roles row is written from this through the same
-- path as feed roles, so matching treats both alike. All text here came from a person
-- outside Kaam: shown escaped, given to the AI only as data.
CREATE TABLE posted_roles (
  id                   integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  role_id              integer NOT NULL REFERENCES roles (id),
  company_id           integer NOT NULL REFERENCES companies (id),
  posted_by_user_id    integer NOT NULL REFERENCES users (id),
  work_mode            varchar(10) NOT NULL,
  location             varchar(200) NOT NULL,
  -- Unbounded by nature; the form caps it at 20,000 characters.
  description          text NOT NULL,
  experience_min_years smallint,
  experience_max_years smallint,
  -- kaam: candidates apply inside Kaam. link: they are sent to apply_link.
  apply_method         varchar(10) NOT NULL,
  apply_link           varchar(1000),
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT posted_roles_role_unique UNIQUE (role_id),
  CONSTRAINT posted_roles_work_mode_valid CHECK (work_mode IN ('remote', 'hybrid', 'onsite')),
  CONSTRAINT posted_roles_apply_method_valid CHECK (apply_method IN ('kaam', 'link')),
  CONSTRAINT posted_roles_apply_link_fits
    CHECK ((apply_method = 'link') = (apply_link IS NOT NULL)),
  CONSTRAINT posted_roles_apply_link_https CHECK (apply_link LIKE 'https://%'),
  CONSTRAINT posted_roles_experience_range CHECK (
    experience_min_years BETWEEN 0 AND 50 AND experience_max_years BETWEEN 0 AND 50
    AND experience_min_years <= experience_max_years)
);

-- Query: a company's posted roles (hiring home and the roles list).
CREATE INDEX posted_roles_company_idx ON posted_roles (company_id);

CREATE TABLE posted_role_skills (
  id             integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  posted_role_id integer NOT NULL REFERENCES posted_roles (id),
  name           varchar(60) NOT NULL,
  position       smallint NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  deleted_at     timestamptz
);

-- One live row per skill per role. Also serves loading a role's skills.
CREATE UNIQUE INDEX posted_role_skills_name_unique
  ON posted_role_skills (posted_role_id, lower(name)) WHERE deleted_at IS NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261226_1802_create_posted_roles.sql', now(), 'kaam-build@localhost');
