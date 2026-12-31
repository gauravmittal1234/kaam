-- Migration: 20261231_1420_invited_card
-- Author: rolish-build
-- Database: postgres/primary
-- Purpose: A team can tell the people it invited apart by what it saw of each when it invited them
-- Rollback: ALTER TABLE people_invitations DROP COLUMN card;

ALTER TABLE people_invitations
  -- What the search showed the team that day: no name, photo or employer. Taken away again when
  -- they say no. Null too for invitations sent before this.
  ADD COLUMN card jsonb
    CONSTRAINT people_invitations_card_not_after_no CHECK (card IS NULL OR status <> 'declined');

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261231_1420_invited_card.sql', now(), 'rolish-build@localhost');
