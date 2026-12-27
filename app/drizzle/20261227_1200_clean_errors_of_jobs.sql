-- Migration: 20261227_1200_clean_errors_of_jobs
-- Author: rolish-build
-- Database: postgres/primary
-- Purpose: Take the values of failed queries, which can be private text, out of stored job errors
-- Rollback: none. What is removed should not have been stored.

-- A job that is done needs no error. `complete` clears it from now on.
UPDATE jobs SET last_error = NULL, updated_at = now()
 WHERE status = 'done' AND last_error IS NOT NULL;

UPDATE jobs
   SET last_error = rtrim(left(last_error, strpos(last_error, 'params:') - 1), E' \n')
                    || ' [values left out]',
       updated_at = now()
 WHERE last_error LIKE '%params:%';

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_1200_clean_errors_of_jobs.sql', now(), 'rolish-build@localhost');
