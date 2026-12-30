-- Migration: 20261230_0550_apply_on_every_portal
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Every major portal in the queue, more reasons why one needs the person, and the first one sent on each site
-- Rollback: ALTER TABLE apply_tasks DROP COLUMN resumed; ALTER TABLE apply_site_choices DROP COLUMN first_sent_at, DROP COLUMN browser_at; the constraints as in 20261230_0540_create_apply_tasks

ALTER TABLE apply_tasks
  -- The last press was reported, and then the site asked something. Apply is not pressed again.
  ADD COLUMN resumed boolean NOT NULL DEFAULT false,
  DROP CONSTRAINT apply_tasks_site_valid,
  DROP CONSTRAINT apply_tasks_reason_valid,
  ADD CONSTRAINT apply_tasks_site_valid CHECK (site IN
    ('greenhouse', 'lever', 'ashby', 'naukri', 'linkedin', 'indeed', 'foundit', 'shine',
     'timesjobs', 'instahyre', 'hirist', 'iimjobs', 'cutshort', 'apna', 'internshala',
     'wellfound', 'workindia', 'glassdoor')),
  ADD CONSTRAINT apply_tasks_reason_valid CHECK (reason IS NULL OR reason IN
    ('sign_in', 'captcha', 'code', 'question', 'send', 'other_site', 'changed_page', 'blocked'));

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
VALUES ('20261230_0550_apply_on_every_portal.sql', now(), 'kaam-build@localhost');
