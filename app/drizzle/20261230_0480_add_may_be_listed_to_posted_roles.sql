-- Migration: 20261230_0480_add_may_be_listed_to_posted_roles
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Whether a company lets search engines list a role it posted on Rolish
-- Rollback: ALTER TABLE posted_roles DROP COLUMN may_be_listed;

-- "Let Google list this job". Roles posted before anybody was asked stay off: nobody agreed for them.
-- The form ticks it for a new role, where the person posting sees it.
ALTER TABLE posted_roles ADD COLUMN may_be_listed boolean NOT NULL DEFAULT false;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0480_add_may_be_listed_to_posted_roles.sql', now(), 'kaam-build@localhost');
