-- Migration: 20261229_0500_create_guide_marks
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Which tips a person has closed, and what they chose about their "Get started" path
-- Rollback: DROP TABLE guide_marks;

-- One row for each thing a person closed or chose: "tip:job-pitch", "path:hidden". What they
-- have done (a pitch sent, a role posted) is never kept here: that is read from the records.
CREATE TABLE guide_marks (
  user_id     integer NOT NULL REFERENCES users (id),
  mark        varchar(60) NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, mark),
  CONSTRAINT guide_marks_mark_valid CHECK (mark ~ '^(tip|path|skip|tips):[a-z0-9-]{2,50}$')
);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261229_0500_create_guide_marks.sql', now(), 'kaam-build@localhost');
