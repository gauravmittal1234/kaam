import { registerEraseStep, runForPerson } from '@/modules/account-deletion';
import { deleteAllForUser } from './sessions';

/** A deleted account: recordings, transcripts, notes and paired browsers. */
registerEraseStep('notetaker', async ({ userId }) => {
  await deleteAllForUser(userId);
  await runForPerson(userId, [
    'DELETE FROM notetaker_pairing_codes WHERE user_id = $1',
    'DELETE FROM notetaker_tokens WHERE user_id = $1',
    'DELETE FROM notetaker_usage WHERE user_id = $1',
  ]);
});
