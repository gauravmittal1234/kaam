-- Migration: 20261227_0100_create_mailboxes
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: The Gmail mailbox a candidate has connected, with its Google tokens encrypted
-- Rollback: DROP TABLE mailboxes;

-- One row per candidate and address. Disconnecting erases the tokens and keeps the row, so
-- the messages sent from that mailbox still know where they went from; connecting the same
-- address again brings the row back.
CREATE TABLE mailboxes (
  id                      integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id                 integer NOT NULL REFERENCES users (id),
  -- As Google gave it, in lower case.
  address                 varchar(320) NOT NULL,
  status                  varchar(16) NOT NULL,
  -- AES-256-GCM, bound to user_id (src/lib/crypto/token-box.ts). Never plain text.
  refresh_token_sealed    varchar(2000),
  access_token_sealed     varchar(6000),
  access_token_expires_at timestamptz,
  connected_at            timestamptz NOT NULL,
  disconnected_at         timestamptz,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mailboxes_user_address_unique UNIQUE (user_id, address),
  CONSTRAINT mailboxes_status_valid CHECK (status IN ('connected', 'needs_reconnect', 'disconnected')),
  CONSTRAINT mailboxes_disconnected_fits CHECK (
    (status = 'disconnected') = (disconnected_at IS NOT NULL)
  ),
  CONSTRAINT mailboxes_connected_has_token CHECK (
    status <> 'connected' OR refresh_token_sealed IS NOT NULL
  ),
  -- Nothing of Google's outlives a disconnect.
  CONSTRAINT mailboxes_disconnected_is_empty CHECK (
    status <> 'disconnected' OR (refresh_token_sealed IS NULL AND access_token_sealed IS NULL)
  ),
  CONSTRAINT mailboxes_access_complete CHECK (
    (access_token_sealed IS NULL) = (access_token_expires_at IS NULL)
  )
);

-- One live mailbox per candidate.
CREATE UNIQUE INDEX mailboxes_live_user_unique ON mailboxes (user_id)
  WHERE disconnected_at IS NULL;

-- One candidate per live address: removing access at Google ends it for the whole Google
-- account, so two people sharing one would cut each other off.
CREATE UNIQUE INDEX mailboxes_live_address_unique ON mailboxes (address)
  WHERE disconnected_at IS NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0100_create_mailboxes.sql', now(), 'kaam-build@localhost');
