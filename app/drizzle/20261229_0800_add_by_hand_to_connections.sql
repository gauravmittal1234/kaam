-- Migration: 20261229_0800_add_by_hand_to_connections
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: How a candidate knows a person they added by hand, without a LinkedIn file
-- Rollback: ALTER TABLE connections DROP COLUMN known_at, DROP COLUMN known_from;

-- Both stay NULL for people from a file. known_at is the candidate's own employer or college,
-- as it stands in their profile: never free text about the other person.
ALTER TABLE connections
  ADD COLUMN known_from varchar(10),
  ADD COLUMN known_at varchar(200),
  ADD CONSTRAINT connections_known_from_valid
    CHECK (known_from IN ('work', 'college', 'friend', 'other')),
  ADD CONSTRAINT connections_known_at_needs_from
    CHECK (known_at IS NULL OR known_from IN ('work', 'college'));

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261229_0800_add_by_hand_to_connections.sql', now(), 'kaam-build@localhost');
