-- Migration: 20261227_0410_create_notetaker_sessions
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Recorded interviews, their consent record and their pieces of audio
-- Rollback: DROP TABLE notetaker_chunks; DROP TABLE notetaker_sessions;

CREATE TABLE notetaker_sessions (
  id                        integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id                   integer NOT NULL REFERENCES users (id),
  -- Made by the extension, so that asking twice gives one session.
  client_session_id         uuid NOT NULL,
  -- The interview it belongs to. Empty when the candidate chose "not linked".
  pitch_id                  integer REFERENCES pitches (id),
  mode                      varchar(20) NOT NULL,
  platform                  varchar(20) NOT NULL,
  extension_version         varchar(40) NOT NULL,
  chunk_seconds             smallint NOT NULL,
  -- As the candidate's computer told it.
  started_at                timestamptz NOT NULL,
  ended_at                  timestamptz,
  finish_reason             varchar(20),
  -- When the server closed it. The 24 hours for its audio count from here.
  finished_at               timestamptz,
  last_chunk_at             timestamptz,
  status                    varchar(20) NOT NULL DEFAULT 'recording',
  transcript_ready_at       timestamptz,
  -- The consent record, exactly as sent, kept as long as the transcript.
  consent_notice_mode       varchar(20) NOT NULL,
  consent_confirmed_at      timestamptz NOT NULL,
  consent_notice_version    integer NOT NULL,
  consent_notice_sha256     char(64) NOT NULL,
  is_consent_notice_copied  boolean NOT NULL,
  consent_received_at       timestamptz NOT NULL,
  -- What the extension was told about the employer, and what the server found itself.
  employer_result           varchar(20) NOT NULL,
  employer_policy           varchar(20) NOT NULL,
  employer_override_at      timestamptz,
  summary_status            varchar(20) NOT NULL DEFAULT 'none',
  summary_attempt_count     smallint NOT NULL DEFAULT 0,
  -- Draft text only. Sending it goes through the reply draft and its approval.
  thank_you_text            varchar(2000),
  created_at                timestamptz NOT NULL DEFAULT now(),
  updated_at                timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notetaker_sessions_client_unique UNIQUE (user_id, client_session_id),
  CONSTRAINT notetaker_sessions_mode_valid CHECK (mode IN ('everyone', 'mic_only')),
  -- No other voices without the candidate's word that the others were told.
  CONSTRAINT notetaker_sessions_consent_fits CHECK (
    (mode = 'everyone' AND consent_notice_mode = 'told_participants')
    OR (mode = 'mic_only' AND consent_notice_mode = 'mic_only')),
  CONSTRAINT notetaker_sessions_platform_valid CHECK (platform IN ('meet', 'zoom', 'teams', 'other')),
  -- 'deleting': hidden and emptied; the files are being removed.
  CONSTRAINT notetaker_sessions_status_valid CHECK (
    status IN ('recording', 'processing', 'ready', 'failed', 'deleting')),
  CONSTRAINT notetaker_sessions_finish_valid CHECK (
    finish_reason IS NULL OR finish_reason IN ('stopped', 'tab_closed', 'interrupted', 'limit')),
  CONSTRAINT notetaker_sessions_finished_fits CHECK (
    status = 'deleting' OR (status = 'recording') = (finished_at IS NULL)),
  CONSTRAINT notetaker_sessions_employer_valid CHECK (
    employer_result IN ('forbids', 'no_known_rule', 'not_checked')
    AND employer_policy IN ('forbids', 'no_known_rule', 'not_checked')
    AND (employer_policy <> 'forbids' OR employer_override_at IS NOT NULL)),
  CONSTRAINT notetaker_sessions_summary_valid CHECK (
    summary_status IN ('none', 'pending', 'ready', 'failed', 'skipped'))
);
-- Query: a candidate's recordings, newest first.
CREATE INDEX notetaker_sessions_user_idx ON notetaker_sessions (user_id, started_at DESC);
-- Query: the worker's look for recordings that still need something.
CREATE INDEX notetaker_sessions_open_idx ON notetaker_sessions (id)
  WHERE status IN ('recording', 'processing', 'deleting') OR summary_status = 'pending';

-- One piece of audio, or the place where one is missing. The row outlives the audio: it is
-- how a gap in the transcript is known.
CREATE TABLE notetaker_chunks (
  id                    integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  notetaker_session_id  integer NOT NULL REFERENCES notetaker_sessions (id) ON DELETE CASCADE,
  track                 varchar(3) NOT NULL,
  seq                   smallint NOT NULL,
  status                varchar(20) NOT NULL,
  -- Why there are no words from this piece, when there are none.
  failure               varchar(20),
  sha256                char(64),
  byte_size             integer,
  start_ms              integer,
  duration_ms           integer,
  -- Set for as long as there may be a file. Private storage, never a public path.
  storage_key           varchar(200),
  attempt_count         smallint NOT NULL DEFAULT 0,
  claimed_at            timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notetaker_chunks_place_unique UNIQUE (notetaker_session_id, track, seq),
  CONSTRAINT notetaker_chunks_track_valid CHECK (track IN ('tab', 'mic')),
  CONSTRAINT notetaker_chunks_seq_valid CHECK (seq BETWEEN 0 AND 479),
  CONSTRAINT notetaker_chunks_status_valid CHECK (
    status IN ('uploading', 'stored', 'transcribed', 'failed', 'missing')),
  CONSTRAINT notetaker_chunks_audio_fits CHECK (
    status NOT IN ('uploading', 'stored') OR (sha256 IS NOT NULL AND byte_size > 0
      AND start_ms IS NOT NULL AND duration_ms > 0 AND storage_key IS NOT NULL)),
  CONSTRAINT notetaker_chunks_failure_fits CHECK (
    (status = 'failed') = (failure IS NOT NULL)
    AND (failure IS NULL OR failure IN ('unreadable', 'expired', 'limit')))
);
-- Query: pieces whose audio may still exist, for the sweep and the storage limit.
CREATE INDEX notetaker_chunks_audio_idx ON notetaker_chunks (notetaker_session_id)
  WHERE storage_key IS NOT NULL;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0410_create_notetaker_sessions.sql', now(), 'kaam-build@localhost');
