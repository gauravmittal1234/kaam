import { registerEraseStep, runForPerson } from '@/modules/account-deletion';

/** A deleted account: every note of an interview, and the promises with it. */
registerEraseStep('debrief', ({ userId }) =>
  runForPerson(userId, [
    'DELETE FROM debrief_promises WHERE debrief_id IN (SELECT id FROM debriefs WHERE user_id = $1)',
    'DELETE FROM debriefs WHERE user_id = $1',
  ]),
);
