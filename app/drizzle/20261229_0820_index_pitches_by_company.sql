-- Migration: 20261229_0820_index_pitches_by_company
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Read one company's sent pitches, to work out how often it answers
-- Rollback: DROP INDEX pitches_company_idx;

-- Query: SELECT ... FROM pitches WHERE company_id = $1 AND deleted_at IS NULL
CREATE INDEX pitches_company_idx ON pitches (company_id) WHERE deleted_at IS NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261229_0820_index_pitches_by_company.sql', now(), 'kaam-build@localhost');
