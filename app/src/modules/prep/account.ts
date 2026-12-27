import { registerEraseStep, runForPerson } from '@/modules/account-deletion';

/** A deleted account: every pack. What the web says about companies names no candidate, and stays. */
registerEraseStep('prep', ({ userId }) =>
  runForPerson(userId, [
    'DELETE FROM interview_prep_runs WHERE user_id = $1',
    'DELETE FROM interview_preps WHERE user_id = $1',
  ]),
);
