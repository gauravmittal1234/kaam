import { registerEraseStep, runForPerson } from '@/modules/account-deletion';

/** A deleted account: the role type and weekly goal the person set. */
registerEraseStep('funnel', ({ userId }) =>
  runForPerson(userId, ['DELETE FROM funnel_goals WHERE user_id = $1']),
);
