-- Migration: 20261226_0900_create_company_research
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Text of a company's own public web pages, read once and reused for every candidate's pitch
-- Rollback: DROP TABLE company_research_pages; DROP TABLE company_research_runs;

-- The latest read of one company's website. One row per company, rewritten on each read.
CREATE TABLE company_research_runs (
  id          integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  company_id  integer NOT NULL REFERENCES companies (id),
  -- ok: at least one page read. empty: the site answered but nothing could be read.
  -- no_website: the company has no stored domain. failed: the site could not be reached.
  status      varchar(12) NOT NULL,
  fetched_at  timestamptz NOT NULL,
  page_count  smallint NOT NULL DEFAULT 0,
  -- A short reason of ours, never text from the site.
  error       varchar(200),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT company_research_runs_company_unique UNIQUE (company_id),
  CONSTRAINT company_research_runs_status_valid
    CHECK (status IN ('ok', 'empty', 'no_website', 'failed')),
  CONSTRAINT company_research_runs_count_range CHECK (page_count >= 0)
);

-- One public page of the company's own site, as plain text. Untrusted: shown escaped, sent
-- to the AI only as delimited data. A page that disappears is soft-deleted, never removed.
CREATE TABLE company_research_pages (
  id             integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  company_id     integer NOT NULL REFERENCES companies (id),
  url            varchar(500) NOT NULL,
  kind           varchar(10) NOT NULL,
  title          varchar(300),
  text           text NOT NULL,
  -- Addresses printed on the page or in its mailto links. Used only to find the company's
  -- own careers inbox.
  contact_emails varchar(255)[] NOT NULL DEFAULT '{}',
  fetched_at     timestamptz NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  deleted_at     timestamptz,
  CONSTRAINT company_research_pages_kind_valid CHECK (kind IN ('home', 'about', 'blog', 'careers')),
  CONSTRAINT company_research_pages_url_https CHECK (url LIKE 'https://%')
);

-- One live row per page of a company. Also serves "the pages of this company".
CREATE UNIQUE INDEX company_research_pages_unique
  ON company_research_pages (company_id, url)
  WHERE deleted_at IS NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261226_0900_create_company_research.sql', now(), 'kaam-build@localhost');
