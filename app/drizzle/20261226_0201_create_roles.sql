-- Migration: 20261226_0201_create_roles
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Open roles read from public job boards, and the places each one names
-- Rollback: DROP TABLE role_locations; DROP TABLE roles;

-- A role is never deleted. One that disappears from its board is closed (closed_at);
-- one that comes back is reopened. All text came from outside and is shown escaped.
CREATE TABLE roles (
  id                   integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  company_id           integer NOT NULL REFERENCES companies (id),
  -- 'manual' is for roles not read from a feed (sample data now, hiring-side posts later).
  provider             varchar(20) NOT NULL,
  external_id          varchar(200) NOT NULL,
  title                varchar(300) NOT NULL,
  department           varchar(200),
  employment_type      varchar(40),
  -- NULL: the posting does not say.
  is_remote            boolean,
  -- india: names a place in India. remote_india: remote and open to India.
  -- remote_unclear: remote with no country named. elsewhere: everything else.
  india_fit            varchar(20) NOT NULL,
  -- Unbounded by nature; the feed reader caps it at 30,000 characters.
  description_text     text NOT NULL,
  apply_url            varchar(1000) NOT NULL,
  posted_at            timestamptz,
  source_updated_at    timestamptz,
  -- Pay exactly as the posting states it, in whole units of pay_currency. Never estimated.
  pay_min              integer,
  pay_max              integer,
  pay_currency         char(3),
  pay_interval         varchar(10),
  -- SHA-256 of what a candidate would read; a change means matches need recomputing.
  content_hash         char(64) NOT NULL,
  -- Same company, same title, same description: the others point at the one that is shown.
  duplicate_of_role_id integer REFERENCES roles (id),
  first_seen_at        timestamptz NOT NULL,
  last_seen_at         timestamptz NOT NULL,
  -- Successful syncs in a row that did not include this role. Two closes it.
  missed_sync_count    smallint NOT NULL DEFAULT 0,
  closed_at            timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT roles_external_unique UNIQUE (company_id, provider, external_id),
  CONSTRAINT roles_provider_valid CHECK (provider IN ('greenhouse', 'lever', 'ashby', 'manual')),
  CONSTRAINT roles_india_fit_valid
    CHECK (india_fit IN ('india', 'remote_india', 'remote_unclear', 'elsewhere')),
  CONSTRAINT roles_apply_url_https CHECK (apply_url LIKE 'https://%'),
  CONSTRAINT roles_pay_complete CHECK (
    (pay_currency IS NULL AND pay_interval IS NULL AND pay_min IS NULL AND pay_max IS NULL)
    OR (pay_currency IS NOT NULL AND pay_interval IS NOT NULL
        AND (pay_min IS NOT NULL OR pay_max IS NOT NULL))),
  CONSTRAINT roles_pay_positive CHECK (pay_min > 0 AND pay_max > 0),
  CONSTRAINT roles_pay_ordered CHECK (pay_min <= pay_max),
  CONSTRAINT roles_pay_interval_valid
    CHECK (pay_interval IN ('year', 'month', 'week', 'day', 'hour', 'unstated')),
  CONSTRAINT roles_missed_range CHECK (missed_sync_count >= 0),
  CONSTRAINT roles_not_own_duplicate CHECK (duplicate_of_role_id <> id)
);

-- Query: a company's open roles, during its sync and on the role screen.
CREATE INDEX roles_company_open_idx ON roles (company_id) WHERE closed_at IS NULL;
-- Query: the other postings grouped under a shown role.
CREATE INDEX roles_duplicate_of_idx ON roles (duplicate_of_role_id)
  WHERE duplicate_of_role_id IS NOT NULL;

CREATE TABLE role_locations (
  id         integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  role_id    integer NOT NULL REFERENCES roles (id),
  -- As the posting wrote it.
  name       varchar(200) NOT NULL,
  -- The Indian city recognised in it, in one fixed spelling; NULL when there is none.
  india_city varchar(60),
  is_india   boolean NOT NULL,
  position   smallint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

-- One live row per place per role. Also serves loading a role's places.
CREATE UNIQUE INDEX role_locations_name_unique
  ON role_locations (role_id, lower(name))
  WHERE deleted_at IS NULL;
-- Query: the city filter on the Matches screen.
CREATE INDEX role_locations_city_idx ON role_locations (india_city)
  WHERE deleted_at IS NULL AND india_city IS NOT NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261226_0201_create_roles.sql', now(), 'kaam-build@localhost');
