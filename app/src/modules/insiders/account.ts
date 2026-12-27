import { inSqlTransaction, lockKey, sqlPool } from '@/lib/db/tx';
import { registerEraseStep, runForPerson } from '@/modules/account-deletion';
import { lockInsider } from './profile';
import { stopProfile } from './queries';
import { cancelAllOf, cancelBookingsOf } from './sessions';

/**
 * A deleted account. Coming sessions are cancelled under the ordinary rules: the other side
 * gets a full refund, and the person's own booking the refund its hour gives. Sessions and
 * the ledger stay, since money moved; their words and names go.
 */
registerEraseStep('insiders', async ({ userId, now }) => {
  const own = await sqlPool().query<{ id: number; isSuspended: boolean }>(
    `SELECT id, suspended_at IS NOT NULL AS "isSuspended" FROM insider_profiles WHERE user_id = $1`,
    [userId],
  );
  for (const { id, isSuspended } of own.rows) {
    // A suspended profile keeps its hashed work address, so the same mailbox cannot start again.
    if (!isSuspended) {
      await inSqlTransaction(async (tx) => {
        await lockKey(tx, lockInsider(userId));
        await stopProfile(tx, userId, now);
      });
    }
    await cancelAllOf(id, 'insider_cancelled', now);
  }
  await cancelBookingsOf(userId, now);
  await runForPerson(userId, [
    `UPDATE insider_profiles SET first_name = 'Former insider', role_title = '', about = '', updated_at = now()
     WHERE user_id = $1`,
    `UPDATE insider_sessions SET note = '', updated_at = now() WHERE candidate_user_id = $1 AND note <> ''`,
    `UPDATE insider_sessions SET meeting_link = NULL, updated_at = now()
     WHERE insider_user_id = $1 AND meeting_link IS NOT NULL`,
    `UPDATE insider_feedback SET comment = '', updated_at = now() WHERE comment <> ''
       AND insider_session_id IN (SELECT id FROM insider_sessions WHERE candidate_user_id = $1)`,
  ]);
});
