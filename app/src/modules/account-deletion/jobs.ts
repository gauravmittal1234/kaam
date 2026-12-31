import { z } from 'zod';
import { dropEndedWaysBack } from '@/lib/auth/way-back';
import { registeredHandlers, registerJobHandler } from '@/lib/jobs/worker';
import { ACCOUNT_ERASE_JOB, ACCOUNT_UPKEEP_JOB } from './constants';
import { eraseClosedAccount, runAccountUpkeep } from './erase';
import { registerEraseStep } from './steps';
import { sqlPool } from '@/lib/db/tx';

/** Background work for deleted accounts. Imported once by the worker. */

/** How they signed in, and the development copies of mail to them. */
registerEraseStep('sign-in', async ({ userId, email, now }) => {
  const pool = sqlPool();
  await pool.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
  // With what else is kept under an address before.
  await dropEndedWaysBack(now, userId);
  await pool.query('DELETE FROM email_changes WHERE user_id = $1', [userId]);
  await pool.query(
    `DELETE FROM jobs WHERE status IN ('queued', 'dead') AND payload->>'userId' = $1
    AND kind <> $2`,
    [String(userId), ACCOUNT_ERASE_JOB],
  );
  // Somebody may have joined again with the address; what is theirs stays.
  await pool.query(
    `DELETE FROM login_codes l USING closed_accounts c
     WHERE c.user_id = $1 AND l.email = $2 AND l.created_at <= c.closed_at`,
    [userId, email],
  );
  await pool.query('DELETE FROM login_codes WHERE user_id = $1', [userId]);
  await pool.query(
    `DELETE FROM dev_mail m USING closed_accounts c
     WHERE c.user_id = $1 AND m.to_address = $2 AND m.created_at < c.closed_at`,
    [userId, email],
  );
});

if (!registeredHandlers()[ACCOUNT_ERASE_JOB]) {
  registerJobHandler(
    ACCOUNT_ERASE_JOB,
    (payload) =>
      eraseClosedAccount(z.object({ userId: z.number().int().positive() }).parse(payload).userId),
    { timeoutMs: 5 * 60_000 },
  );
}
if (!registeredHandlers()[ACCOUNT_UPKEEP_JOB]) {
  registerJobHandler(ACCOUNT_UPKEEP_JOB, () => runAccountUpkeep(), { timeoutMs: 10 * 60_000 });
}
