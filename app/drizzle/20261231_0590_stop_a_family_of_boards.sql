-- Migration: 20261231_0590_stop_a_family_of_boards
-- Author: rolish-build
-- Database: postgres/primary
-- Purpose: One refusal stops every board of the same system, not only the one that gave it
-- Rollback: ALTER TABLE board_stops DROP COLUMN stops_family;

-- False: an employer's own robots.txt on its own host, which says nothing about the others.
ALTER TABLE board_stops ADD COLUMN stops_family boolean NOT NULL DEFAULT true;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261231_0590_stop_a_family_of_boards.sql', now(), 'rolish-build@localhost');
