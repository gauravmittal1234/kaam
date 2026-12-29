import { registerEraseStep, runForPerson } from '@/modules/account-deletion';

/** A deleted account: every practice and every word said in it. No sound was ever kept. */
registerEraseStep('practice', ({ userId }) =>
  runForPerson(userId, [
    'DELETE FROM practice_answers WHERE practice_session_id IN (SELECT id FROM practice_sessions WHERE user_id = $1)',
    'DELETE FROM practice_sessions WHERE user_id = $1',
  ]),
);
