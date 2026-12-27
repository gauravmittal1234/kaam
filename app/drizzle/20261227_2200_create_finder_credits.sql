-- Migration: 20261227_1900_create_finder_credits
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Credits of the email finder used in each month, so that a monthly limit can stop it
-- Rollback: DROP TABLE finder_credits;

-- One row per month. It says nothing about who was looked for, or for whom.
CREATE TABLE finder_credits (
  id           integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  -- The first day of the month in India.
  month        date NOT NULL,
  -- Includes what searches still under way may use. The service counts in parts of a credit.
  credits_used numeric(10, 2) NOT NULL DEFAULT 0,
  requests     integer NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT finder_credits_month_key UNIQUE (month),
  CONSTRAINT finder_credits_first_day_check CHECK (EXTRACT(DAY FROM month) = 1),
  CONSTRAINT finder_credits_not_negative_check CHECK (credits_used >= 0 AND requests >= 0)
);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_2200_create_finder_credits.sql', now(), 'kaam-build@localhost');
