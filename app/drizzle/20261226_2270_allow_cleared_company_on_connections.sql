-- Migration: 20261226_2270_allow_cleared_company_on_connections
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Remember that the candidate cleared a connection's company
-- Rollback: UPDATE connections SET company_source = NULL WHERE company_name IS NULL; restore the earlier check

-- company_source 'candidate' with no company: the candidate cleared it, so a later upload
-- must not bring it back.
ALTER TABLE connections
  DROP CONSTRAINT connections_company_fits,
  ADD CONSTRAINT connections_company_fits CHECK (
    (company_name IS NULL) = (company_key IS NULL)
    AND (company_name IS NULL OR company_source IS NOT NULL)
    AND (company_name IS NOT NULL OR company_source IS NULL OR company_source = 'candidate'));

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261226_2270_allow_cleared_company_on_connections.sql', now(), 'kaam-build@localhost');
