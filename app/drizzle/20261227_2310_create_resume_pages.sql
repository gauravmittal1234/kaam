-- Migration: 20261227_1910_create_resume_pages
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: How a person wants their resume to look, and the resume they chose to put on the web
-- Rollback: DROP TABLE resume_page_addresses; DROP TABLE resume_pages; DROP TABLE resume_settings;

-- One row per person. The contact lines typed here are used in the person's own files and,
-- line by line and only when chosen, on their page. Nothing else reads them.
CREATE TABLE resume_settings (
  id         integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id    integer NOT NULL REFERENCES users (id),
  -- Validated in code on every read and write, and never queried by content.
  settings   jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- Query: a person's own settings.
  CONSTRAINT resume_settings_user_id_key UNIQUE (user_id)
);

-- One page per person. What is public is the copy in "content", taken when they pressed
-- Publish. Taking the page down deletes the copy and its file; the row stays for the address
-- and for a decision by staff.
CREATE TABLE resume_pages (
  id             integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id        integer NOT NULL REFERENCES users (id),
  published_at   timestamptz,
  content        jsonb,
  -- Of everything that went into the copy, to tell when the profile has moved on.
  content_hash   char(64),
  -- The PDF people download from the page, in file storage. A random key made by our code.
  file_key       varchar(200),
  shows_email    boolean NOT NULL DEFAULT false,
  shows_phone    boolean NOT NULL DEFAULT false,
  shows_city     boolean NOT NULL DEFAULT false,
  shows_links    boolean NOT NULL DEFAULT false,
  -- Search engines may list it. Off until the person turns it on.
  is_listed      boolean NOT NULL DEFAULT false,
  -- Taken down by staff. It cannot be published again until they allow it.
  blocked_at     timestamptz,
  blocked_reason varchar(20),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  -- Query: a person's own page.
  CONSTRAINT resume_pages_user_id_key UNIQUE (user_id),
  CONSTRAINT resume_pages_copy_check CHECK (
    (published_at IS NULL AND content IS NULL AND content_hash IS NULL AND file_key IS NULL)
    OR (published_at IS NOT NULL AND content IS NOT NULL AND content_hash IS NOT NULL AND file_key IS NOT NULL)
  ),
  CONSTRAINT resume_pages_blocked_check CHECK (
    (blocked_at IS NULL AND blocked_reason IS NULL)
    OR (blocked_at IS NOT NULL AND blocked_reason IS NOT NULL AND published_at IS NULL)
  ),
  CONSTRAINT resume_pages_blocked_reason_check
    CHECK (blocked_reason IN ('impersonation', 'other_people', 'abuse', 'false_claims'))
);

-- Query: the staff desk's list of pages taken down.
CREATE INDEX resume_pages_blocked_at_idx ON resume_pages (blocked_at DESC) WHERE blocked_at IS NOT NULL;

-- Every address a page has had. An old one opens nothing, but stays the person's own, so that
-- nobody else can stand at an address they gave out.
CREATE TABLE resume_page_addresses (
  id         integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  page_id    integer NOT NULL REFERENCES resume_pages (id),
  address    varchar(40) NOT NULL,
  retired_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- Query: the page at an address.
  CONSTRAINT resume_page_addresses_address_key UNIQUE (address),
  CONSTRAINT resume_page_addresses_shape_check CHECK (address ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(address) >= 3)
);

-- A page has one address in use. Query: the address of a page.
CREATE UNIQUE INDEX resume_page_addresses_in_use_key ON resume_page_addresses (page_id) WHERE retired_at IS NULL;
-- Query: all the addresses of a page, when it is erased.
CREATE INDEX resume_page_addresses_page_id_idx ON resume_page_addresses (page_id);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_2310_create_resume_pages.sql', now(), 'kaam-build@localhost');
