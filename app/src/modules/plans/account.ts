import { sqlPool } from '@/lib/db/tx';
import { registerEraseStep } from '@/modules/account-deletion';

/**
 * What a candidate used of their month, what they were given and what they asked to be told goes
 * with the account. The purchases stay: money moved, and the row holds a plan, dates and amounts
 * and no words about the person.
 */
registerEraseStep('plans', async ({ userId }) => {
  await sqlPool().query('DELETE FROM plan_uses WHERE user_id = $1', [userId]);
  await sqlPool().query('DELETE FROM plan_gifts WHERE user_id = $1', [userId]);
  await sqlPool().query('DELETE FROM plan_wishes WHERE user_id = $1', [userId]);
  // Which job they were on when they went to pay.
  await sqlPool().query('UPDATE plan_passes SET back_to = NULL WHERE user_id = $1', [userId]);
});
