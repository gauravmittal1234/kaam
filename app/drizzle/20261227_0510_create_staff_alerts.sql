-- Migration: 20261227_0510_create_staff_alerts
-- Author: rolish-build
-- Database: postgres/primary
-- Purpose: What staff have already been told about, so each thing is said once
-- Rollback: DROP TABLE staff_alerts;

CREATE TABLE staff_alerts (
  id           integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  -- Which queue, and the item's id in it. The queues are different tables, so no foreign key.
  queue        varchar(40) NOT NULL,
  item_id      integer NOT NULL,
  -- "new", or a clock's name with "_soon" or "_late".
  stage        varchar(40) NOT NULL,
  notified_at  timestamptz NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT staff_alerts_once UNIQUE (queue, item_id, stage)
);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261227_0510_create_staff_alerts.sql', now(), 'rolish-build@localhost');
