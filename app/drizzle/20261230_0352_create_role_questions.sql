-- Migration: 20261230_0352_create_role_questions
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Up to five questions a team asks with a role, and what each applicant answered
-- Rollback: DROP TABLE application_answers; DROP TABLE role_questions;

CREATE TABLE role_questions (
  id           integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  role_id      integer NOT NULL REFERENCES roles (id),
  position     smallint NOT NULL,
  kind         varchar(10) NOT NULL,
  prompt       varchar(200) NOT NULL,
  -- The choices, for a question of that kind. Empty for the others.
  options      jsonb NOT NULL DEFAULT '[]',
  is_required  boolean NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  -- A question that is changed is retired and a new one written: old answers keep their question.
  deleted_at   timestamptz,
  CONSTRAINT role_questions_kind_valid CHECK (kind IN ('text', 'choice', 'yes_no', 'number')),
  CONSTRAINT role_questions_position_valid CHECK (position BETWEEN 0 AND 4),
  CONSTRAINT role_questions_options_list CHECK (jsonb_typeof(options) = 'array')
);
-- Query: SELECT ... FROM role_questions WHERE role_id = $1 AND deleted_at IS NULL ORDER BY position
CREATE UNIQUE INDEX role_questions_place ON role_questions (role_id, position) WHERE deleted_at IS NULL;

CREATE TABLE application_answers (
  id                integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  application_id    integer NOT NULL REFERENCES applications (id),
  role_question_id  integer NOT NULL REFERENCES role_questions (id),
  answer            varchar(1000) NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT application_answers_not_blank CHECK (length(btrim(answer)) > 0),
  -- Query: the answers of one application, and of a list of them
  CONSTRAINT application_answers_once UNIQUE (application_id, role_question_id)
);
-- Query: who gave this answer to this question (the filter on the applicants list)
CREATE INDEX application_answers_question_idx ON application_answers (role_question_id);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0352_create_role_questions.sql', now(), 'kaam-build@localhost');
