-- Migration: 20261227_1700_create_ai_spend
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: What the paid AI has cost, by day and kind of work, so that a daily limit can stop it
-- Rollback: DROP TABLE ai_spend;

-- One row per day (in India), kind of work and model. It says nothing about who asked for what.
CREATE TABLE ai_spend (
  id            integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  day           date NOT NULL,
  task          varchar(60) NOT NULL,
  model         varchar(100) NOT NULL,
  calls         integer NOT NULL DEFAULT 0,
  input_units   bigint NOT NULL DEFAULT 0,
  output_units  bigint NOT NULL DEFAULT 0,
  searches      integer NOT NULL DEFAULT 0,
  -- Millionths of a US dollar, worked out from list prices when the call ended.
  cost_micros   bigint NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ai_spend_day_task_model_key UNIQUE (day, task, model),
  CONSTRAINT ai_spend_not_negative_check
    CHECK (calls >= 0 AND input_units >= 0 AND output_units >= 0 AND searches >= 0 AND cost_micros >= 0)
);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_1700_create_ai_spend.sql', now(), 'kaam-build@localhost');
