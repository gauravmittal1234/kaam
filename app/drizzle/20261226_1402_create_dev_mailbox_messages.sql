-- Migration: 20261226_1402_create_dev_mailbox_messages
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Development mailbox for candidate mail: sent messages are stored here instead of being sent, and replies can be simulated
-- Rollback: DROP TABLE dev_mailbox_messages;

-- Append-only: rows are never updated, so there is no updated_at. Never used in production.
CREATE TABLE dev_mailbox_messages (
  id                integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  -- Whose mailbox this stands in for.
  account_user_id   integer NOT NULL REFERENCES users (id),
  -- out: the candidate sent it. in: a simulated reply.
  direction         varchar(3) NOT NULL,
  -- The same key is the same message: a second send with it stores nothing.
  idempotency_key   varchar(200),
  message_id        varchar(64) NOT NULL,
  thread_id         varchar(64) NOT NULL,
  rfc_message_id    varchar(300),
  in_reply_to       varchar(300),
  from_address      varchar(320) NOT NULL,
  from_name         varchar(200),
  -- Comma-separated addresses.
  to_addresses      varchar(2000) NOT NULL,
  cc_addresses      varchar(2000) NOT NULL DEFAULT '',
  subject           varchar(300) NOT NULL,
  -- Unbounded by nature: the full text.
  body              text NOT NULL,
  -- File name, type, size and (for text files) the text of each attachment. Written and
  -- read whole by the development mailbox adapter and never queried into.
  attachments       jsonb NOT NULL DEFAULT '[]',
  is_auto_submitted boolean NOT NULL DEFAULT false,
  is_bounce         boolean NOT NULL DEFAULT false,
  created_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dev_mailbox_messages_direction_valid CHECK (direction IN ('out', 'in')),
  CONSTRAINT dev_mailbox_messages_key_unique UNIQUE (idempotency_key),
  CONSTRAINT dev_mailbox_messages_message_unique UNIQUE (message_id)
);

-- Query: the messages of one thread, oldest first.
CREATE INDEX dev_mailbox_messages_thread_idx ON dev_mailbox_messages (thread_id, id);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261226_1402_create_dev_mailbox_messages.sql', now(), 'kaam-build@localhost');
