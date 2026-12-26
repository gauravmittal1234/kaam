-- Migration: 20261226_2030_create_mail_send_attempts
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: A durable record of each send the Gmail adapter starts, written before Gmail is called, so a lost answer is checked and never sent again (review 04, finding 4)
-- Rollback: DROP TABLE mail_send_attempts;

CREATE TABLE mail_send_attempts (
  id                  integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  -- Whose mailbox the send is from.
  user_id             integer NOT NULL REFERENCES users (id),
  -- The caller's key for this exact mail (it holds a fingerprint of the content).
  idempotency_key     varchar(200) NOT NULL,
  -- Set when the mailbox is known to have the message; the ids it gave.
  finished_at         timestamptz,
  provider_message_id varchar(255),
  provider_thread_id  varchar(255),
  rfc_message_id      varchar(300),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  -- Set when it is certain nothing went: a later send under the key starts a new row.
  deleted_at          timestamptz,
  CONSTRAINT mail_send_attempts_finished_complete CHECK (
    finished_at IS NULL OR (provider_message_id IS NOT NULL AND provider_thread_id IS NOT NULL)
  )
);

-- One live attempt per mailbox and key: this is what makes "begin" tell a first attempt
-- from a later one, also when two workers start at the same moment.
CREATE UNIQUE INDEX mail_send_attempts_live_key_idx
  ON mail_send_attempts (user_id, idempotency_key)
  WHERE deleted_at IS NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261226_2030_create_mail_send_attempts.sql', now(), 'kaam-build@localhost');
