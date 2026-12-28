import { registerEraseStep, runForPerson } from '@/modules/account-deletion';

/** A deleted account: the answer about the morning email, and what was picked. */
registerEraseStep('picks', ({ userId }) =>
  runForPerson(userId, [
    'DELETE FROM morning_picks WHERE user_id = $1',
    'DELETE FROM morning_pick_days WHERE user_id = $1',
    'DELETE FROM morning_pick_settings WHERE user_id = $1',
  ]),
);
