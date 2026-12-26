-- Migration: 20261226_0911_create_do_not_contact
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Addresses and domains that must never be written to through Kaam
-- Rollback: DROP TABLE do_not_contact_entries;

CREATE TABLE do_not_contact_entries (
  id         integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  -- address: one mailbox. domain: every mailbox at that domain and its subdomains.
  kind       varchar(8) NOT NULL,
  value      varchar(255) NOT NULL,
  -- Why it is listed, in our words (for example "asked not to be contacted").
  reason     varchar(200) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CONSTRAINT do_not_contact_kind_valid CHECK (kind IN ('address', 'domain')),
  CONSTRAINT do_not_contact_value_lower CHECK (value = lower(value))
);

-- One live entry per address or domain. Also serves the look-up before approval.
CREATE UNIQUE INDEX do_not_contact_unique
  ON do_not_contact_entries (kind, value)
  WHERE deleted_at IS NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261226_0911_create_do_not_contact.sql', now(), 'kaam-build@localhost');
