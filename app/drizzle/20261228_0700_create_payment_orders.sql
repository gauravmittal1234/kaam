-- Purpose: What Rolish asked a payment service to collect, so a payment can always be found again
-- Rollback: DROP TABLE payment_orders; ALTER TABLE insider_sessions DROP COLUMN charge_looked_at;

-- One row for each thing paid for (`reference`, such as "session:12"). It holds no name, card or
-- bank detail: whose session it was is on the session.
CREATE TABLE payment_orders (
  id            integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  provider      varchar(20) NOT NULL,
  -- A test order and a real one never stand for each other.
  is_live       boolean NOT NULL,
  reference     varchar(100) NOT NULL,
  amount_paise  integer NOT NULL,
  -- Our own random name for it at the service, stored before the service is asked: an order whose
  -- answer was lost is found again by it.
  receipt       varchar(40) NOT NULL,
  -- The service's name for it. Null until its answer arrives.
  order_id      varchar(64),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payment_orders_reference_unique UNIQUE (provider, is_live, reference),
  CONSTRAINT payment_orders_receipt_unique UNIQUE (receipt),
  CONSTRAINT payment_orders_order_id_unique UNIQUE (provider, order_id),
  CONSTRAINT payment_orders_provider_valid CHECK (provider IN ('razorpay')),
  CONSTRAINT payment_orders_amount_positive CHECK (amount_paise > 0)
);

-- When a payment for an ended hold was last looked for: a late one can take days to appear.
ALTER TABLE insider_sessions ADD COLUMN charge_looked_at timestamptz;

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261228_0700_create_payment_orders.sql', now(), 'kaam-build@localhost');
