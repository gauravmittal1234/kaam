-- Migration: 20261231_0540_apply_on_every_portal
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Every major portal in the queue, more reasons why one needs the person, and the first one sent on each site
-- Rollback: ALTER TABLE apply_tasks DROP COLUMN resumed, DROP COLUMN applied_on, DROP COLUMN confirmed_by; ALTER TABLE apply_site_choices DROP COLUMN first_sent_at, DROP COLUMN browser_at; the constraints as in 20261231_0530_create_apply_tasks

ALTER TABLE apply_tasks
  -- The last press was reported, and then the site asked something. Apply is not pressed again.
  ADD COLUMN resumed boolean NOT NULL DEFAULT false,
  -- The site whose form it was, when the portal led on to another one. It is counted there.
  ADD COLUMN applied_on varchar(20),
  -- Who says that it went: the site on its page, the site by email, or only the person
  ADD COLUMN confirmed_by varchar(8),
  ADD CONSTRAINT apply_tasks_applied_on_valid CHECK (applied_on IS NULL OR applied_on IN
    ('greenhouse', 'lever', 'ashby', 'naukri', 'linkedin', 'indeed', 'foundit', 'shine',
     'timesjobs', 'instahyre', 'hirist', 'iimjobs', 'cutshort', 'apna', 'internshala',
     'wellfound', 'workindia', 'glassdoor')),
  ADD CONSTRAINT apply_tasks_confirmed_by_valid
    CHECK (confirmed_by IS NULL OR confirmed_by IN ('site', 'email', 'person')),
  DROP CONSTRAINT apply_tasks_site_valid,
  DROP CONSTRAINT apply_tasks_reason_valid,
  ADD CONSTRAINT apply_tasks_site_valid CHECK (site IN
    ('greenhouse', 'lever', 'ashby', 'naukri', 'linkedin', 'indeed', 'foundit', 'shine',
     'timesjobs', 'instahyre', 'hirist', 'iimjobs', 'cutshort', 'apna', 'internshala',
     'wellfound', 'workindia', 'glassdoor')),
  ADD CONSTRAINT apply_tasks_reason_valid CHECK (reason IS NULL OR reason IN
    ('sign_in', 'captcha', 'code', 'question', 'send', 'by_hand', 'other_site', 'changed_page', 'blocked'));

ALTER TABLE apply_site_choices
  -- The first application of this person that went through there. Before it, they press send.
  ADD COLUMN first_sent_at timestamptz,
  -- When a connected browser last said that Chrome lets it open this site
  ADD COLUMN browser_at timestamptz,
  DROP CONSTRAINT apply_site_choices_site_valid,
  ADD CONSTRAINT apply_site_choices_site_valid CHECK (site IN
    ('greenhouse', 'lever', 'ashby', 'naukri', 'linkedin', 'indeed', 'foundit', 'shine',
     'timesjobs', 'instahyre', 'hirist', 'iimjobs', 'cutshort', 'apna', 'internshala',
     'wellfound', 'workindia', 'glassdoor'));

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261231_0540_apply_on_every_portal.sql', now(), 'kaam-build@localhost');
