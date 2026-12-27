import { sqlPool } from '@/lib/db/tx';
import { registerEraseStep } from '@/modules/account-deletion';

/** A deleted account: the same address on the waitlist, unless it joined again since. */
registerEraseStep('waitlist', async ({ userId, email }) => {
  await sqlPool().query(
    `DELETE FROM waitlist_entries w USING closed_accounts c
     WHERE c.user_id = $1 AND w.email = $2 AND w.created_at <= c.closed_at`,
    [userId, email],
  );
});
