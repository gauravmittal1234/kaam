-- Migration: 20261227_0750_create_offer_counters
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: What a candidate is about to answer to an offer, drafted with AI or by hand
-- Rollback: DROP TABLE offer_counters;

-- Private to the candidate until they send it. The newest row with text is the current one.
CREATE TABLE offer_counters (
  id           integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  offer_id     integer NOT NULL REFERENCES offers (id),
  user_id      integer NOT NULL REFERENCES users (id),
  -- Empty: a draft that was asked for and did not arrive. It still counts for the day.
  body         varchar(4000) NOT NULL DEFAULT '',
  is_ai_draft  boolean NOT NULL,
  sent_at      timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT offer_counters_sent_has_text CHECK (sent_at IS NULL OR body <> '')
);
-- Query: the current counter of one offer.
CREATE INDEX offer_counters_offer_idx ON offer_counters (offer_id, id DESC);
-- Query: how many drafts one person asked for today.
CREATE INDEX offer_counters_user_idx ON offer_counters (user_id, created_at) WHERE is_ai_draft;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0750_create_offer_counters.sql', now(), 'kaam-build@localhost');
