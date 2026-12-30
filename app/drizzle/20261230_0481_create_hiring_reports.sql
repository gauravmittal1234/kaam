-- Migration: 20261230_0481_create_hiring_reports
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: The monthly hiring report, kept as it was counted
-- Rollback: DROP TABLE hiring_reports;

-- What the open jobs added up to when a month's report was counted. Written once and never
-- changed, so that a report somebody quoted stays what it was. No person's data in it.
CREATE TABLE hiring_reports (
  month date PRIMARY KEY,
  counted_at timestamptz NOT NULL,
  facts jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT hiring_reports_month_is_first_day CHECK (extract(day FROM month) = 1)
);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0481_create_hiring_reports.sql', now(), 'kaam-build@localhost');
