-- Migration: 20261228_0300_create_funnel_goals
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: What a candidate set for their funnel: the kind of role, and applications a week
-- Rollback: DROP TABLE funnel_goals;

-- One row per candidate, made when they first change something. A null means not chosen:
-- the kind of role is then guessed from the titles they want, and the usual goal is shown.
CREATE TABLE funnel_goals (
  user_id      integer PRIMARY KEY REFERENCES users (id),
  role_type    varchar(20),
  weekly_goal  smallint,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT funnel_goals_role_type_valid CHECK (role_type IN
    ('engineering', 'data', 'product', 'design', 'sales', 'marketing', 'operations', 'support',
     'finance', 'people')),
  CONSTRAINT funnel_goals_weekly_goal_valid CHECK (weekly_goal BETWEEN 1 AND 40)
);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261228_0300_create_funnel_goals.sql', now(), 'kaam-build@localhost');
