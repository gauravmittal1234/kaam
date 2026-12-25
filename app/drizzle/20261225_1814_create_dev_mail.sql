-- Migration: 20261225_1814_create_dev_mail
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Development mailbox: notices to our own users are stored here instead of being sent
-- Rollback: DROP TABLE dev_mail;

-- Append-only: rows are never updated, so there is no updated_at.
CREATE TABLE dev_mail (
  id         integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  channel    varchar(20) NOT NULL DEFAULT 'email',
  to_address varchar(320) NOT NULL,
  subject    varchar(300) NOT NULL,
  -- Unbounded by nature: the full text of the notice.
  body       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dev_mail_channel_valid CHECK (channel IN ('email', 'whatsapp'))
);

-- Query: newest messages first, optionally for one address.
CREATE INDEX dev_mail_to_address_created_at_idx ON dev_mail (to_address, created_at DESC);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261225_1814_create_dev_mail.sql', now(), 'kaam-build@localhost');
