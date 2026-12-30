-- Migration: 20261230_0430_create_guide_tours
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: How far a person is in the guided tour, so that it goes on after a reload or on another device
-- Rollback: DROP TABLE guide_tours;

-- One row for each person who answered the welcome card. No row: the tour was not offered yet, or
-- they have not answered. The row goes with the account.
CREATE TABLE guide_tours (
  user_id      integer PRIMARY KEY REFERENCES users (id),
  -- running: on the way. finished: seen to the end. closed: ended before that, at `stop`.
  status       varchar(20) NOT NULL,
  -- The stop they are at or closed it at, as named in src/modules/guide/tour/stops.ts. "welcome":
  -- they said "Not now" to the first card.
  stop         varchar(40) NOT NULL,
  -- The first time each. Starting it again changes neither, so that people are counted once.
  started_at   timestamptz,
  finished_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT guide_tours_status_valid CHECK (status IN ('running', 'finished', 'closed')),
  CONSTRAINT guide_tours_stop_valid CHECK (stop ~ '^[a-z0-9-]{2,40}$'),
  CONSTRAINT guide_tours_started_fits CHECK (status = 'closed' OR started_at IS NOT NULL),
  CONSTRAINT guide_tours_finished_fits CHECK (status <> 'finished' OR finished_at IS NOT NULL)
);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261230_0430_create_guide_tours.sql', now(), 'kaam-build@localhost');
