-- Migration: 20261228_0500_create_company_logos
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: A company's own logo, read from its own website, or the record that none was found
-- Rollback: DROP TABLE company_logos;

-- One row per company that has been looked at. The picture is always one Rolish drew again
-- from the site's icon: 128 by 128, WebP. The site's own bytes are never kept.
CREATE TABLE company_logos (
  company_id      integer PRIMARY KEY REFERENCES companies (id),
  -- The domain that was looked at. The picture counts only while the company still has it.
  website_domain  varchar(255) NOT NULL,
  looked_at       timestamptz NOT NULL,
  -- The latest look. A picture from an earlier one stays when a later look fails.
  outcome         varchar(20) NOT NULL,
  content_hash    char(64),
  image           bytea,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT company_logos_outcome_valid CHECK (outcome IN
    ('looking', 'found', 'no_icon', 'blocked', 'unreachable', 'failed')),
  CONSTRAINT company_logos_image_has_hash CHECK ((image IS NULL) = (content_hash IS NULL)),
  CONSTRAINT company_logos_found_has_image CHECK (outcome <> 'found' OR image IS NOT NULL),
  CONSTRAINT company_logos_hash_valid CHECK (content_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT company_logos_image_small CHECK (octet_length(image) BETWEEN 1 AND 65536)
);

-- Pictures are served by their hash. Not unique: two companies may share one.
CREATE INDEX company_logos_content_hash_idx ON company_logos (content_hash)
  WHERE content_hash IS NOT NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261228_0500_create_company_logos.sql', now(), 'kaam-build@localhost');
