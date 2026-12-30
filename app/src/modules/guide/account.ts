import { registerEraseStep, runForPerson } from '@/modules/account-deletion';

/** A deleted account: the tips the person closed, what they chose about the path, and their tour. */
registerEraseStep('guide', ({ userId }) =>
  runForPerson(userId, [
    'DELETE FROM guide_marks WHERE user_id = $1',
    'DELETE FROM guide_tours WHERE user_id = $1',
  ]),
);
