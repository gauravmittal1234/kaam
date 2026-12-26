-- Migration: 20261226_2220_add_approved_identity_to_pitches
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Keep the name and voice intro that were approved, and whether the "also on Kaam" notice was shown at Send
-- Rollback: ALTER TABLE pitches DROP COLUMN approved_candidate_name, DROP COLUMN approved_voice_intro_id, DROP COLUMN is_kaam_notice_shown;

-- Additive; a constant default does not rewrite the table. Pitches approved or sent before
-- this keep NULL and false, so none of them is copied to a hiring team: when it is not
-- known what was approved or shown, nothing is copied.
ALTER TABLE pitches
  ADD COLUMN approved_candidate_name varchar(120),
  ADD COLUMN approved_voice_intro_id integer REFERENCES voice_intros (id),
  -- Set when the candidate presses Send, from the screen they pressed it on.
  ADD COLUMN is_kaam_notice_shown    boolean NOT NULL DEFAULT false;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261226_2220_add_approved_identity_to_pitches.sql', now(), 'kaam-build@localhost');
