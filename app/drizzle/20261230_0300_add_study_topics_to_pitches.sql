-- Migration: 20261230_0300_add_study_topics_to_pitches
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: The topics weighed for the case study of a pitch, and one the candidate asked for instead
-- Rollback: ALTER TABLE pitches DROP COLUMN study_topics, DROP COLUMN wanted_topic;

-- study_topics: up to three topics with how well each fits, and which one the study is about.
-- NULL: the pitch was written before they were kept.
-- wanted_topic: the title of the one to write about next. NULL: the AI picks. Cleared when the
-- new study is written. Both go with the pitch when the account is erased.
ALTER TABLE pitches
  ADD COLUMN study_topics jsonb,
  ADD COLUMN wanted_topic varchar(200);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0300_add_study_topics_to_pitches.sql', now(), 'kaam-build@localhost');
