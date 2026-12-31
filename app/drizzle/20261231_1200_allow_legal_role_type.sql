-- Migration: 20261231_1200_allow_legal_role_type
-- Author: rolish-build
-- Database: postgres/primary
-- Purpose: Legal is a kind of role a person can choose for their weekly goal
-- Rollback: UPDATE funnel_goals SET role_type = 'operations' WHERE role_type = 'legal'; then the old CHECK without 'legal'

ALTER TABLE funnel_goals DROP CONSTRAINT funnel_goals_role_type_valid;
ALTER TABLE funnel_goals ADD CONSTRAINT funnel_goals_role_type_valid CHECK (role_type IN
  ('engineering', 'data', 'product', 'design', 'sales', 'marketing', 'operations', 'support',
   'finance', 'people', 'legal'));

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261231_1200_allow_legal_role_type.sql', now(), 'rolish-build@localhost');
