-- Migration: 20261230_0353_create_scorecards
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: What a team looks for in a role, and what each interviewer saw of it in an applicant
-- Rollback: DROP TABLE application_scores; DROP TABLE application_scorecards; DROP TABLE role_criteria;

CREATE TABLE role_criteria (
  id          integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  role_id     integer NOT NULL REFERENCES roles (id),
  position    smallint NOT NULL,
  name        varchar(60) NOT NULL,
  -- What good looks like, in the team's own words.
  hint        varchar(200),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz,
  CONSTRAINT role_criteria_position_valid CHECK (position BETWEEN 0 AND 5),
  CONSTRAINT role_criteria_name_not_blank CHECK (length(btrim(name)) > 0)
);
-- Query: SELECT ... FROM role_criteria WHERE role_id = $1 AND deleted_at IS NULL ORDER BY position
CREATE UNIQUE INDEX role_criteria_place ON role_criteria (role_id, position) WHERE deleted_at IS NULL;

-- One card per interviewer and applicant. Until submitted_at is set it is a draft, and only its
-- author may know that it exists.
CREATE TABLE application_scorecards (
  id              integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  application_id  integer NOT NULL REFERENCES applications (id),
  author_user_id  integer NOT NULL REFERENCES users (id),
  submitted_at    timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  -- Query: the cards of one application
  CONSTRAINT application_scorecards_once UNIQUE (application_id, author_user_id)
);

CREATE TABLE application_scores (
  id                integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  scorecard_id      integer NOT NULL REFERENCES application_scorecards (id),
  role_criterion_id integer NOT NULL REFERENCES role_criteria (id),
  -- 1 not seen, 2 some, 3 good, 4 strong. NULL in a draft: not decided yet, or did not come up.
  score             smallint,
  evidence          varchar(1000) NOT NULL DEFAULT '',
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT application_scores_score_valid CHECK (score BETWEEN 1 AND 4),
  -- Query: the scores of one card
  CONSTRAINT application_scores_once UNIQUE (scorecard_id, role_criterion_id)
);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0353_create_scorecards.sql', now(), 'kaam-build@localhost');
