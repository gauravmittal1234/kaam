-- Migration: 20261230_0403_create_plan_gifts
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Pitches given on top of what is free, to use at any time, and which uses came from them
-- Rollback: ALTER TABLE plan_uses DROP CONSTRAINT plan_uses_one_source, DROP COLUMN gift_id; DROP TABLE plan_gifts

-- Something given, not bought: it has no price and no last day.
CREATE TABLE plan_gifts (
  id          integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id     integer NOT NULL REFERENCES users (id),
  feature     varchar(40) NOT NULL,
  amount      integer NOT NULL,
  -- was_invited: they came by a friend's link. friend_pitched: a friend they invited sent a first pitch.
  reason      varchar(20) NOT NULL,
  -- What it was given for, "friend:12". The same thing is never given for twice.
  reference   varchar(80) NOT NULL,
  given_at    timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT plan_gifts_once UNIQUE (user_id, reason, reference),
  CONSTRAINT plan_gifts_amount_positive CHECK (amount > 0),
  CONSTRAINT plan_gifts_reason_valid CHECK (reason IN ('was_invited', 'friend_pitched'))
);

-- Taken from this gift. Both this and pass_id NULL: from what is free that month.
ALTER TABLE plan_uses
  ADD COLUMN gift_id integer REFERENCES plan_gifts (id),
  ADD CONSTRAINT plan_uses_one_source CHECK (pass_id IS NULL OR gift_id IS NULL);
-- Query: how much of a gift is used
CREATE INDEX plan_uses_gift_idx ON plan_uses (gift_id) WHERE gift_id IS NOT NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0403_create_plan_gifts.sql', now(), 'kaam-build@localhost');
