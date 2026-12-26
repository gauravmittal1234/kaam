-- Migration: 20261226_2100_create_connections
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: A candidate's own LinkedIn connections, read from the export file they upload
-- Rollback: DROP TABLE connection_sort_runs; DROP TABLE connections; DROP TABLE connection_imports;

-- One row per uploaded file. The file itself is never kept: only what kind it was and
-- how many rows it gave. Append-only, so no updated_at.
CREATE TABLE connection_imports (
  id            integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id       integer NOT NULL REFERENCES users (id),
  -- with_company: the file has a company or position column. names_only: it does not
  -- (LinkedIn exports made from 20 Dec 2026).
  format        varchar(14) NOT NULL,
  row_count     integer NOT NULL,
  added_count   integer NOT NULL,
  updated_count integer NOT NULL,
  missing_count integer NOT NULL,
  skipped_count integer NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT connection_imports_format_valid CHECK (format IN ('with_company', 'names_only'))
);

-- Query: a candidate's latest upload.
CREATE INDEX connection_imports_user_idx ON connection_imports (user_id, id);

-- Other people's personal data, held for one candidate and shown to nobody else. Every
-- read filters on user_id. There is no email column, and there must not be one: an
-- address in the file is dropped when the file is read. Rows are removed for good when
-- the candidate deletes them (this table is an exception to "soft delete only").
-- Every text column is untrusted text from a file: shown escaped, never as HTML.
CREATE TABLE connections (
  id                   integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id              integer NOT NULL REFERENCES users (id),
  -- The normalised profile address when the file has one, else name and connected date.
  -- A re-upload finds the same person by it.
  match_key            varchar(400) NOT NULL,
  first_name           varchar(120) NOT NULL,
  last_name            varchar(120) NOT NULL,
  -- Only ever an https address on linkedin.com; anything else in the file is dropped.
  profile_url          varchar(300),
  connected_on         date,
  company_name         varchar(200),
  -- company_name lower-cased with legal endings removed; how connections are grouped
  -- and matched to a company on Kaam (exact equality only).
  company_key          varchar(200),
  -- file: from the upload. candidate: typed by the candidate, and kept on re-upload.
  company_source       varchar(10),
  position             varchar(200),
  role_group           varchar(20) NOT NULL DEFAULT 'other',
  -- rules: our keyword rules. ai: the optional AI sort. candidate: set by hand.
  role_group_source    varchar(10) NOT NULL DEFAULT 'rules',
  is_in_latest_export  boolean NOT NULL DEFAULT true,
  last_import_id       integer NOT NULL REFERENCES connection_imports (id),
  -- The last time the candidate pressed "Copy message and open LinkedIn" for this person.
  linkedin_opened_at   timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT connections_user_key_unique UNIQUE (user_id, match_key),
  CONSTRAINT connections_company_source_valid CHECK (
    company_source IS NULL OR company_source IN ('file', 'candidate')),
  CONSTRAINT connections_company_fits CHECK (
    (company_name IS NULL) = (company_key IS NULL) AND (company_name IS NULL) = (company_source IS NULL)),
  CONSTRAINT connections_role_group_valid CHECK (
    role_group IN ('recruiting', 'engineering', 'product', 'design', 'sales_marketing', 'leadership', 'other')),
  CONSTRAINT connections_role_group_source_valid CHECK (
    role_group_source IN ('rules', 'ai', 'candidate')),
  CONSTRAINT connections_profile_url_https CHECK (profile_url IS NULL OR profile_url LIKE 'https://%')
);

-- Query: a candidate's list in name order, a page at a time.
CREATE INDEX connections_user_name_idx ON connections (user_id, last_name, first_name, id);
-- Query: a candidate's connections at one company ("You know N people"), and the counts per company.
CREATE INDEX connections_user_company_idx ON connections (user_id, company_key);

-- One row per optional AI sort of position titles, to hold a daily limit. Append-only.
CREATE TABLE connection_sort_runs (
  id          integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id     integer NOT NULL REFERENCES users (id),
  title_count integer NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Query: how many sorts a candidate ran in the last 24 hours.
CREATE INDEX connection_sort_runs_user_idx ON connection_sort_runs (user_id, created_at);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261226_2100_create_connections.sql', now(), 'kaam-build@localhost');
