import { registerEraseStep, runForPerson } from '@/modules/account-deletion';

/** A deleted account: every offer made to the person or typed in by them. The team loses its copy too. */
registerEraseStep('offers', ({ userId }) =>
  runForPerson(userId, [
    `DELETE FROM offer_counters WHERE user_id = $1
       OR offer_id IN (SELECT id FROM offers WHERE candidate_user_id = $1)`,
    'DELETE FROM offers WHERE candidate_user_id = $1',
  ]),
);
