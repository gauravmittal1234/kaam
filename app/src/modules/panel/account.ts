import { registerEraseStep, runForPerson } from '@/modules/account-deletion';

/** A deleted account: its connected side panels. The people it saved are the network's. */
registerEraseStep('panel', async ({ userId }) => {
  await runForPerson(userId, [
    'DELETE FROM panel_pairing_codes WHERE user_id = $1',
    'DELETE FROM panel_tokens WHERE user_id = $1',
    'DELETE FROM panel_usage WHERE user_id = $1',
  ]);
});
