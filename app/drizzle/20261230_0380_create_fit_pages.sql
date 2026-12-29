-- Migration: 20261230_0380_create_fit_pages
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: A page a candidate makes for one job: how their work answers the posting, on a private link
-- Rollback: DROP TABLE fit_runs; DROP TABLE fit_page_views; DROP TABLE fit_pages;

CREATE TABLE fit_pages (
  id integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users (id),
  -- Null once the job itself is gone: the page keeps its own words for it
  role_id integer REFERENCES roles (id) ON DELETE SET NULL,
  role_title varchar(300) NOT NULL,
  company_name varchar(300) NOT NULL,
  -- What the job asks for, what answers it, and what else the page shows, as the candidate left it
  draft jsonb NOT NULL,
  -- The posting and the profile the draft was read from: the same pair is never read twice
  read_key char(64) NOT NULL,
  -- The only secret of the public address. Null until it is first published, then kept
  token varchar(43),
  published_at timestamptz,
  -- The copy people see. Null while the page is down
  content jsonb,
  content_hash char(64),
  -- The resume behind its download button, when the candidate added one
  file_key text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_fit_pages_user_id_role_id UNIQUE (user_id, role_id),
  CONSTRAINT uq_fit_pages_token UNIQUE (token),
  CONSTRAINT ck_fit_pages_published CHECK (
    (published_at IS NULL) = (content IS NULL) AND (published_at IS NULL OR token IS NOT NULL)
  )
);
CREATE INDEX idx_fit_pages_role_id ON fit_pages (role_id);

-- That a page was opened and when. Nothing about who opened it.
CREATE TABLE fit_page_views (
  id integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  page_id integer NOT NULL REFERENCES fit_pages (id) ON DELETE CASCADE,
  viewed_at timestamptz NOT NULL DEFAULT now()
);
-- Query: how often a page was opened, and when last
CREATE INDEX idx_fit_page_views_page_id_viewed_at ON fit_page_views (page_id, viewed_at);

-- One row for each time the AI read a posting beside a profile: bounds what a person can spend in a day.
CREATE TABLE fit_runs (
  id integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now()
);
-- Query: runs of a person in the last 24 hours
CREATE INDEX idx_fit_runs_user_id_created_at ON fit_runs (user_id, created_at);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0380_create_fit_pages.sql', now(), 'kaam-build@localhost');
