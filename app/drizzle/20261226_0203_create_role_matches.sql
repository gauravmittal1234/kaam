-- Migration: 20261226_0203_create_role_matches
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: How well each open role fits each candidate, why, and what the candidate did with it
-- Rollback: DROP TABLE candidate_match_summaries; DROP TABLE role_matches;

-- One row per candidate per role. Belongs to the candidate: no hiring-side query reads it.
CREATE TABLE role_matches (
  id                     integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id                integer NOT NULL REFERENCES users (id),
  role_id                integer NOT NULL REFERENCES roles (id),
  -- The explained score, 0 to 100, from fixed rules.
  score                  smallint NOT NULL,
  -- score plus the optional AI adjustment; the list is ordered by this.
  rank_score             smallint NOT NULL,
  -- Fails something the candidate said they need (role, place or pay). Kept and listable.
  is_outside_preferences boolean NOT NULL,
  state                  varchar(12) NOT NULL DEFAULT 'new',
  state_changed_at       timestamptz,
  -- The reasons shown to the candidate: a list of { kind, dimension, text }, written and
  -- read whole through one Zod schema (modules/matching/types.ts) and never queried into.
  reasons                jsonb NOT NULL,
  -- Optional note from the AI for the top few matches. Untrusted text, shown escaped.
  ai_note                varchar(600),
  ai_adjustment          smallint NOT NULL DEFAULT 0,
  -- What the note was written for (role content, profile and preferences); a change clears it.
  ai_key                 char(64),
  computed_at            timestamptz NOT NULL,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT role_matches_unique UNIQUE (user_id, role_id),
  CONSTRAINT role_matches_score_range CHECK (score BETWEEN 0 AND 100),
  CONSTRAINT role_matches_rank_range CHECK (rank_score BETWEEN 0 AND 100),
  CONSTRAINT role_matches_adjustment_range CHECK (ai_adjustment BETWEEN -10 AND 10),
  CONSTRAINT role_matches_state_valid CHECK (state IN ('new', 'saved', 'dismissed'))
);

-- Query: a candidate's list, best first, inside or outside their preferences.
CREATE INDEX role_matches_list_idx
  ON role_matches (user_id, is_outside_preferences, rank_score DESC, role_id);

-- When a candidate's matches were last worked out, so the screen can tell "not yet" from "none".
CREATE TABLE candidate_match_summaries (
  id               integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id          integer NOT NULL REFERENCES users (id),
  computed_at      timestamptz NOT NULL,
  considered_count integer NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT candidate_match_summaries_user_unique UNIQUE (user_id),
  CONSTRAINT candidate_match_summaries_count_range CHECK (considered_count >= 0)
);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261226_0203_create_role_matches.sql', now(), 'kaam-build@localhost');
