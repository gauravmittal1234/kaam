import { inSqlTransaction, lockKey, sqlPool } from '@/lib/db/tx';
import { registerAddressHold, registerEraseStep, runForPerson } from '@/modules/account-deletion';
import { payLastTime } from './payouts';
import { lockInsider } from './profile';
import { forgetWordsOfClosed, isStillOwed, stopProfile } from './queries';
import { cancelAllOf, cancelBookingsOf } from './sessions';

/**
 * A deleted account. Coming sessions are cancelled under the ordinary rules: the other side
 * gets a full refund, and the person's own booking the refund its hour gives. Sessions and
 * the ledger stay, since money moved; their words and names go. The link of a session that is
 * not settled yet waits for that, as do the words of an open report: see `forgetWordsOfClosed`.
 */
registerEraseStep('insiders', async ({ userId, closedAt }) => {
  const own = await sqlPool().query<{ id: number; isSuspended: boolean }>(
    `SELECT id, suspended_at IS NOT NULL AS "isSuspended" FROM insider_profiles WHERE user_id = $1`,
    [userId],
  );
  for (const { id, isSuspended } of own.rows) {
    // A suspended profile keeps its hashed work address, so the same mailbox cannot start again.
    if (!isSuspended) {
      await inSqlTransaction(async (tx) => {
        await lockKey(tx, lockInsider(userId));
        await stopProfile(tx, userId, closedAt);
      });
    }
    await cancelAllOf(id, 'insider_cancelled', closedAt);
  }
  await cancelBookingsOf(userId, closedAt);
  await payLastTime(userId, closedAt);
  await runForPerson(userId, [
    'DELETE FROM insider_payout_details WHERE user_id = $1',
    'DELETE FROM insider_session_notes WHERE user_id = $1',
    `UPDATE insider_payouts SET shown = '', updated_at = now() WHERE user_id = $1`,
    `UPDATE insider_profiles SET first_name = 'Former insider', role_title = '', about = '', updated_at = now()
     WHERE user_id = $1`,
    `DELETE FROM insider_availability WHERE insider_profile_id IN
       (SELECT id FROM insider_profiles WHERE user_id = $1)`,
    `DELETE FROM insider_availability_changes WHERE insider_profile_id IN
       (SELECT id FROM insider_profiles WHERE user_id = $1)`,
    `UPDATE insider_sessions SET note = '', updated_at = now() WHERE candidate_user_id = $1 AND note <> ''`,
    `UPDATE insider_feedback SET comment = '', updated_at = now() WHERE comment <> ''
       AND insider_session_id IN (SELECT id FROM insider_sessions WHERE candidate_user_id = $1)`,
  ]);
  await forgetWordsOfClosed();
});

registerAddressHold('insiders', isStillOwed);
