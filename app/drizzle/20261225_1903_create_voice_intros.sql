-- Migration: 20261225_1903_create_voice_intros
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: The candidate's own recorded voice introduction (20 to 60 seconds)
-- Rollback: DROP TABLE voice_intros;

CREATE TABLE voice_intros (
  id               integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id          integer NOT NULL REFERENCES users (id),
  storage_key      varchar(200) NOT NULL,
  content_type     varchar(100) NOT NULL,
  byte_size        integer NOT NULL,
  duration_seconds smallint NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  -- Set when the candidate deletes or replaces the recording; the audio is removed from storage.
  deleted_at       timestamptz,
  CONSTRAINT voice_intros_duration_range CHECK (duration_seconds BETWEEN 20 AND 60),
  CONSTRAINT voice_intros_byte_size_positive CHECK (byte_size > 0)
);

-- At most one live recording per candidate. Also serves loading it.
CREATE UNIQUE INDEX voice_intros_one_live_per_user
  ON voice_intros (user_id) WHERE deleted_at IS NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261225_1903_create_voice_intros.sql', now(), 'kaam-build@localhost');
