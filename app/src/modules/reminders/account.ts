import { registerEraseStep, runForPerson } from '@/modules/account-deletion';

registerEraseStep('reminders', ({ userId }) =>
  runForPerson(userId, ['DELETE FROM reminders WHERE user_id = $1']),
);
