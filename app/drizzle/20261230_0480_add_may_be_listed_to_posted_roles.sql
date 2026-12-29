-- "Let Google list this job". Roles posted before anybody was asked stay off: nobody agreed for them.
-- The form ticks it for a new role, where the person posting sees it.
ALTER TABLE posted_roles ADD COLUMN may_be_listed boolean NOT NULL DEFAULT false;
