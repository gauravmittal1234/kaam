import { registerEraseStep, runForPerson } from '@/modules/account-deletion';

/** A deleted account: the pay figures the person noted for roles. */
registerEraseStep('pay', ({ userId }) =>
  runForPerson(userId, ['DELETE FROM candidate_pay_notes WHERE user_id = $1']),
);
