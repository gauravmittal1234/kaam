-- Migration: 20261231_1030_naukri_profile_resume
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: The resume on a person's own Naukri profile: whether Rolish may replace it, which one goes back, and which years of work forms get
-- Rollback: DROP TABLE apply_profile_resumes; ALTER TABLE candidate_preferences DROP COLUMN years_for_forms; ALTER TABLE apply_tasks DROP COLUMN profile_version, DROP COLUMN profile_ready_at, DROP COLUMN profile_shown; the reason constraint as in 20261231_1020_apply_on_every_portal

ALTER TABLE apply_tasks
  -- The file that must be on their profile there before Apply is pressed. NULL: the profile is left alone
  ADD COLUMN profile_version char(64),
  -- When the page showed it, and the file name and date it showed
  ADD COLUMN profile_ready_at timestamptz,
  ADD COLUMN profile_shown varchar(320),
  ALTER COLUMN reason TYPE varchar(20),
  DROP CONSTRAINT apply_tasks_reason_valid,
  ADD CONSTRAINT apply_tasks_reason_valid CHECK (reason IS NULL OR reason IN
    ('sign_in', 'captcha', 'code', 'question', 'send', 'by_hand', 'other_site', 'changed_page',
     'resume_not_updated', 'blocked'));

-- One row a person and site. It holds no password and no page of the site.
CREATE TABLE apply_profile_resumes (
  id             integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id        integer NOT NULL REFERENCES users (id),
  site           varchar(20) NOT NULL,
  -- NULL: never asked, and then nothing is replaced
  mode           varchar(6),
  -- Which wording they read, and when
  wording        varchar(20),
  chosen_at      timestamptz,
  -- Their usual one: the resume in Rolish, or a file they gave us
  usual_kind     varchar(6),
  usual_key      varchar(200),
  usual_name     varchar(120),
  -- Since when a job's resume is, or may be, on their profile, and for which application
  job_since      timestamptz,
  task_id        integer REFERENCES apply_tasks (id) ON DELETE SET NULL,
  -- The browser that puts the usual one back, and until when. No foreign key: browsers are cleared away.
  leased_by      integer,
  lease_until    timestamptz,
  restore_version char(64),
  tries          integer NOT NULL DEFAULT 0,
  -- Why it could not be put back. It then waits for the person.
  failed_reason  varchar(20),
  -- One update alone, with no application, when the person wants to see that it works
  trial          varchar(6),
  tried_at       timestamptz,
  tried_shown    varchar(320),
  put_back_at    timestamptz,
  put_back_shown varchar(320),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT apply_profile_resumes_unique UNIQUE (user_id, site),
  CONSTRAINT apply_profile_resumes_site_valid CHECK (site IN ('naukri')),
  CONSTRAINT apply_profile_resumes_mode_valid CHECK (mode IS NULL OR mode IN ('update', 'leave')),
  CONSTRAINT apply_profile_resumes_mode_whole
    CHECK ((mode IS NULL) = (wording IS NULL) AND (mode IS NULL) = (chosen_at IS NULL)),
  CONSTRAINT apply_profile_resumes_trial_valid CHECK (trial IS NULL OR trial IN ('asked', 'there', 'failed')),
  -- Nothing is replaced without one that goes back
  CONSTRAINT apply_profile_resumes_has_usual CHECK (mode IS DISTINCT FROM 'update' OR usual_kind IS NOT NULL),
  CONSTRAINT apply_profile_resumes_usual_valid CHECK (usual_kind IS NULL OR usual_kind IN ('rolish', 'file')),
  CONSTRAINT apply_profile_resumes_file_whole CHECK (usual_kind IS DISTINCT FROM 'file' OR usual_key IS NOT NULL),
  CONSTRAINT apply_profile_resumes_lease_whole
    CHECK ((leased_by IS NULL) = (lease_until IS NULL) AND (leased_by IS NULL) = (restore_version IS NULL)),
  CONSTRAINT apply_profile_resumes_failed_valid CHECK (failed_reason IS NULL OR failed_reason IN
    ('sign_in', 'captcha', 'code', 'changed_page', 'blocked'))
);
-- The foreign key
CREATE INDEX apply_profile_resumes_task_id_idx ON apply_profile_resumes (task_id);

ALTER TABLE candidate_preferences
  -- Where their own words and the dates of their jobs give different years: which one forms get. NULL: not asked
  ADD COLUMN years_for_forms varchar(7),
  ADD CONSTRAINT candidate_preferences_years_valid
    CHECK (years_for_forms IS NULL OR years_for_forms IN ('said', 'counted'));

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261231_1030_naukri_profile_resume.sql', now(), 'kaam-build@localhost');
