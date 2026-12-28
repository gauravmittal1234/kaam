import { registerEraseStep, runForPerson } from '@/modules/account-deletion';

registerEraseStep('email-rules', ({ userId }) =>
  runForPerson(userId, ['DELETE FROM email_rules WHERE user_id = $1']),
);
