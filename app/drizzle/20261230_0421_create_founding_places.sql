-- Migration: 20261230_0421_create_founding_places
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: The founding offer: one row for each of the first 100 companies that took it
-- Rollback: DROP TABLE founding_places; the grants in plan_passes stay until they end.

CREATE TABLE founding_places (
  -- The number of the place, 1 to 100. The check is what makes a 101st impossible, whatever the
  -- code does. A place that has ended is not given again.
  place            smallint PRIMARY KEY CONSTRAINT founding_places_place_valid
                     CHECK (place BETWEEN 1 AND 100),
  -- Once for each company, ever.
  company_id       integer NOT NULL CONSTRAINT founding_places_company_unique UNIQUE
                     REFERENCES companies (id),
  -- The grant itself: what it adds, from when, until when, and who accepted it.
  pass_id          integer NOT NULL CONSTRAINT founding_places_pass_unique UNIQUE
                     REFERENCES plan_passes (id),
  accepted_at      timestamptz NOT NULL,
  -- May Rolish say that this company hires here? Asked apart, never assumed, can be taken back.
  may_be_named     boolean NOT NULL DEFAULT false,
  naming_chosen_at timestamptz NOT NULL,
  reminded_at      timestamptz,
  -- Set when staff ended it before its last day.
  ended_at         timestamptz,
  ended_by         varchar(60),
  end_reason       varchar(20),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT founding_places_reason_valid CHECK (
    end_reason IN ('no_replies', 'company_asked', 'misuse')),
  CONSTRAINT founding_places_end_complete CHECK (
    (ended_at IS NULL) = (ended_by IS NULL) AND (ended_at IS NULL) = (end_reason IS NULL))
);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0421_create_founding_places.sql', now(), 'kaam-build@localhost');
