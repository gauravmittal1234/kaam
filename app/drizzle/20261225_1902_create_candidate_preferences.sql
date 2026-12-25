-- Migration: 20261225_1902_create_candidate_preferences
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: What a candidate is looking for, and (kept apart) their private pay figures
-- Rollback: DROP TABLE candidate_private_pay; DROP TABLE candidate_preference_items; DROP TABLE candidate_preferences;

CREATE TABLE candidate_preferences (
  id                 integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id            integer NOT NULL REFERENCES users (id),
  is_open_to_remote  boolean NOT NULL DEFAULT false,
  -- NULL = not said. 0 = can join immediately.
  notice_period_days smallint,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT candidate_preferences_user_id_unique UNIQUE (user_id),
  CONSTRAINT candidate_preferences_notice_range CHECK (notice_period_days BETWEEN 0 AND 365)
);

-- The multi-choice preferences, one row per chosen value.
CREATE TABLE candidate_preference_items (
  id                      integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  candidate_preference_id integer NOT NULL REFERENCES candidate_preferences (id),
  kind                    varchar(20) NOT NULL,
  value                   varchar(120) NOT NULL,
  position                smallint NOT NULL,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now(),
  deleted_at              timestamptz,
  CONSTRAINT candidate_preference_items_kind_valid
    CHECK (kind IN ('role_title', 'location', 'industry', 'funding_stage', 'company_size'))
);

-- One live row per value per kind, ignoring letter case. Also serves loading a candidate's choices.
CREATE UNIQUE INDEX candidate_preference_items_value_unique
  ON candidate_preference_items (candidate_preference_id, kind, lower(value))
  WHERE deleted_at IS NULL;

-- PRIVATE. The candidate's pay figures, in whole rupees a year.
-- Product rule: minimum pay is never shown to hiring teams and never leaves the server in
-- any hiring-side response. It is kept in its own table so that no query over profiles or
-- preferences can pick it up. Only app/src/modules/profile/private-pay.ts may read or
-- write this table (pinned by private-pay.test.ts). Do not join to it from anywhere else.
CREATE TABLE candidate_private_pay (
  id              integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id         integer NOT NULL REFERENCES users (id),
  minimum_pay_inr integer,
  current_pay_inr integer,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT candidate_private_pay_user_id_unique UNIQUE (user_id),
  CONSTRAINT candidate_private_pay_minimum_range
    CHECK (minimum_pay_inr BETWEEN 0 AND 1000000000),
  CONSTRAINT candidate_private_pay_current_range
    CHECK (current_pay_inr BETWEEN 0 AND 1000000000)
);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261225_1902_create_candidate_preferences.sql', now(), 'kaam-build@localhost');
