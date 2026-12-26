-- Migration: 20261226_0100_bind_login_codes_to_browser
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Tie each sign-in code to the browser that asked for it, mark codes asked for
--          by a browser already known for the email, and stop storing a placeholder
--          when the caller's address is not known (review items 2, 3 and 4)
-- Rollback: ALTER TABLE login_codes DROP COLUMN request_token_hash, DROP COLUMN is_known_device;
--           UPDATE login_codes SET ip_hash = repeat('0', 64) WHERE ip_hash IS NULL;
--           ALTER TABLE login_codes ALTER COLUMN ip_hash SET NOT NULL;

ALTER TABLE login_codes
  -- SHA-256 of the random token held in the requesting browser's cookie, hex.
  -- Null only on rows written before this change; those can no longer be used.
  ADD COLUMN request_token_hash char(64),
  -- True when the request came from a browser that had signed in as this email before.
  ADD COLUMN is_known_device boolean NOT NULL DEFAULT false,
  -- Null when the caller's address is not known; such rows count toward no address limit.
  ALTER COLUMN ip_hash DROP NOT NULL;

-- attempt_count now counts wrong guesses only (a correct one no longer adds to it).
COMMENT ON COLUMN login_codes.attempt_count IS 'Wrong guesses made against this code.';

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261226_0100_bind_login_codes_to_browser.sql', now(), 'kaam-build@localhost');
