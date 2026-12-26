-- Migration: 20261226_0200_add_company_facts
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Public company-level facts, where each came from, and the company's public job board
-- Rollback: DROP TABLE company_fact_sources; ALTER TABLE companies DROP COLUMN website_domain, DROP COLUMN industry, DROP COLUMN funding_stage, DROP COLUMN size_band, DROP COLUMN hq_location, DROP COLUMN has_india_presence, DROP COLUMN board_provider, DROP COLUMN board_token;

-- Additive only: existing rows keep working with every new column NULL.
-- NULL always means "not known". A fact is never guessed.
ALTER TABLE companies
  ADD COLUMN website_domain     varchar(255),
  -- One of the fixed lists in app/src/modules/profile/types.ts (INDUSTRIES, FUNDING_STAGES,
  -- COMPANY_SIZE_BANDS), so a candidate's preference can be compared with it directly.
  ADD COLUMN industry           varchar(60),
  ADD COLUMN funding_stage      varchar(30),
  ADD COLUMN size_band          varchar(20),
  ADD COLUMN hq_location        varchar(120),
  ADD COLUMN has_india_presence boolean,
  -- The public careers feed roles are read from. Both set, or neither.
  ADD COLUMN board_provider     varchar(20),
  ADD COLUMN board_token        varchar(100),
  ADD CONSTRAINT companies_website_domain_lower CHECK (website_domain = lower(website_domain)),
  ADD CONSTRAINT companies_board_provider_valid
    CHECK (board_provider IN ('greenhouse', 'lever', 'ashby')),
  ADD CONSTRAINT companies_board_complete
    CHECK ((board_provider IS NULL) = (board_token IS NULL));

-- One live company per public board. Also serves "find the company for this board".
CREATE UNIQUE INDEX companies_board_unique
  ON companies (board_provider, lower(board_token))
  WHERE deleted_at IS NULL AND board_provider IS NOT NULL;

-- Where each fact on a company came from, shown to candidates next to the fact.
CREATE TABLE company_fact_sources (
  id          integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  company_id  integer NOT NULL REFERENCES companies (id),
  field       varchar(30) NOT NULL,
  source_text varchar(300) NOT NULL,
  source_url  varchar(500),
  -- The day the fact was last checked against its source; NULL when it was not checked.
  checked_on  date,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT company_fact_sources_unique UNIQUE (company_id, field),
  CONSTRAINT company_fact_sources_field_valid CHECK (field IN
    ('name', 'website_domain', 'industry', 'funding_stage', 'size_band', 'hq_location',
     'has_india_presence', 'board')),
  CONSTRAINT company_fact_sources_url_https CHECK (source_url LIKE 'https://%')
);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261226_0200_add_company_facts.sql', now(), 'kaam-build@localhost');
