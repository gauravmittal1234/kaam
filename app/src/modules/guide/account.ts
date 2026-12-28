import { registerEraseStep, runForPerson } from '@/modules/account-deletion';

/** A deleted account: the tips the person closed and what they chose about the path. */
registerEraseStep('guide', ({ userId }) =>
  runForPerson(userId, ['DELETE FROM guide_marks WHERE user_id = $1']),
);
