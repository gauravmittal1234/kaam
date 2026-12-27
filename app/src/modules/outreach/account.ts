import { registerEraseStep, runForPerson } from '@/modules/account-deletion';
import { disconnectOwnMailbox } from './disconnect';

/** A deleted account: Google is asked to end the connection first, while the token is still here. */
registerEraseStep('outreach', async ({ userId }) => {
  await disconnectOwnMailbox(userId);
  await runForPerson(userId, [
    'DELETE FROM outreach_events WHERE user_id = $1',
    'UPDATE outreach_messages SET reply_to_reply_id = NULL WHERE user_id = $1 AND reply_to_reply_id IS NOT NULL',
    'DELETE FROM outreach_replies WHERE user_id = $1',
    'DELETE FROM outreach_messages WHERE user_id = $1',
    'DELETE FROM pitch_outreach WHERE user_id = $1',
  ]);
});
