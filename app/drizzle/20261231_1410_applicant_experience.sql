-- Migration: 20261231_1410_applicant_experience
-- Author: rolish-build
-- Database: postgres/primary
-- Purpose: The database can look for applicants by years of work, over all of them and not the newest 500
-- Rollback: ALTER TABLE applications DROP COLUMN worked_months, DROP COLUMN is_working, DROP COLUMN worked_read_on;

ALTER TABLE applications
  -- Months of work, by the dates on the resume they sent. Null: it does not say.
  ADD COLUMN worked_months smallint CONSTRAINT applications_worked_months_check CHECK (worked_months >= 0),
  -- One of those jobs goes on, so the months grow with the calendar.
  ADD COLUMN is_working boolean NOT NULL DEFAULT false,
  -- Counted up to this day. Null: the resume has not been read for it yet; the app does that.
  ADD COLUMN worked_read_on date;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261231_1410_applicant_experience.sql', now(), 'rolish-build@localhost');
