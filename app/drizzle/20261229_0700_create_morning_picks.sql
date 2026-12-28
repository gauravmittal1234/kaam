-- Migration: 20261229_0700_create_morning_picks
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: The morning email with up to three new jobs: who wants it, and what was picked
-- Rollback: DROP TABLE morning_picks, morning_pick_days, morning_pick_settings;

-- One row per candidate, made when they first answer. No row: never asked, and no email goes.
CREATE TABLE morning_pick_settings (
  user_id       integer PRIMARY KEY REFERENCES users (id),
  is_on         boolean NOT NULL,
  turned_on_at  timestamptz,
  -- Random, and good for one thing: turning this email off. It is in the email's own link.
  stop_token    varchar(43) NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT morning_pick_settings_stop_token_key UNIQUE (stop_token),
  CONSTRAINT morning_pick_settings_on_has_time CHECK (NOT is_on OR turned_on_at IS NOT NULL)
);

-- One look per person per day in India, also when nothing fitted. The key is what makes a
-- second email impossible.
CREATE TABLE morning_pick_days (
  user_id     integer NOT NULL REFERENCES users (id),
  day         date NOT NULL,
  -- Set before the email is handed over, and taken back only when it surely did not leave.
  emailed_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day)
);

CREATE TABLE morning_picks (
  user_id     integer NOT NULL,
  role_id     integer NOT NULL REFERENCES roles (id),
  day         date NOT NULL,
  position    smallint NOT NULL,
  reason      varchar(300) NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  -- A role is picked for a person once, ever.
  PRIMARY KEY (user_id, role_id),
  CONSTRAINT morning_picks_place_key UNIQUE (user_id, day, position),
  CONSTRAINT morning_picks_position_valid CHECK (position BETWEEN 1 AND 3),
  CONSTRAINT morning_picks_day_fkey FOREIGN KEY (user_id, day)
    REFERENCES morning_pick_days (user_id, day)
);
CREATE INDEX morning_picks_role_id_idx ON morning_picks (role_id);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261229_0700_create_morning_picks.sql', now(), 'kaam-build@localhost');
