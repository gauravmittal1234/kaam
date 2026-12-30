-- Migration: 20261231_0550_add_smartrecruiters_boards
-- Author: rolish-build
-- Database: postgres/primary
-- Purpose: Read SmartRecruiters boards, and ask every board only for what changed
-- Rollback: DROP TABLE refused_postings; DROP TABLE board_stamps; ALTER TABLE roles DROP COLUMN list_hash; then, once no row uses 'smartrecruiters', restore companies_board_provider_valid from 20261226_0200 and roles_provider_valid from 20261229_0600.

ALTER TABLE companies DROP CONSTRAINT companies_board_provider_valid;
ALTER TABLE companies
  ADD CONSTRAINT companies_board_provider_valid
    CHECK (board_provider IN ('greenhouse', 'lever', 'ashby', 'smartrecruiters'));

ALTER TABLE roles DROP CONSTRAINT roles_provider_valid;
ALTER TABLE roles
  -- What the board's list said of it when its description was read. Set only for a board that
  -- keeps descriptions apart: the same hash next time means there is nothing to read again.
  ADD COLUMN list_hash char(64),
  ADD CONSTRAINT roles_provider_valid
    CHECK (provider IN ('greenhouse', 'lever', 'ashby', 'smartrecruiters', 'manual', 'kaam',
      'added', 'direct'));

-- What each board sent with its last full answer, to ask it "has this changed?".
CREATE TABLE board_stamps (
  company_id    integer PRIMARY KEY REFERENCES companies (id),
  -- The board it is for, and the rules that read it: with another board or newer rules it is
  -- not sent, and everything is read again.
  board         varchar(130) NOT NULL,
  rules         smallint NOT NULL,
  etag          varchar(500),
  last_modified varchar(500),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT board_stamps_not_empty CHECK (etag IS NOT NULL OR last_modified IS NOT NULL)
);

-- Postings that were on a company's own board and are not shown, because they ask for money or
-- for papers. Kept so that they are not read again, and so that staff can look at them.
CREATE TABLE refused_postings (
  id          integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  company_id  integer NOT NULL REFERENCES companies (id),
  provider    varchar(20) NOT NULL,
  external_id varchar(200) NOT NULL,
  title       varchar(300) NOT NULL,
  reason      varchar(20) NOT NULL,
  -- The posting's own words.
  quote       varchar(200) NOT NULL,
  list_hash   char(64),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT refused_postings_once UNIQUE (company_id, provider, external_id),
  CONSTRAINT refused_postings_reason_valid CHECK (reason IN ('money', 'identity'))
);

-- Query: the newest reading of a company, and readings older than a month
CREATE INDEX role_sync_runs_started_idx ON role_sync_runs (started_at);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261231_0550_add_smartrecruiters_boards.sql', now(), 'rolish-build@localhost');
