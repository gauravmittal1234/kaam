import { registerEraseStep, runForPerson } from '@/modules/account-deletion';

/** A deleted account: the people in the file they uploaded. */
registerEraseStep('network', ({ userId }) =>
  runForPerson(userId, [
    'DELETE FROM connections WHERE user_id = $1',
    'DELETE FROM connection_imports WHERE user_id = $1',
    'DELETE FROM connection_sort_runs WHERE user_id = $1',
    'DELETE FROM connection_usage WHERE user_id = $1',
  ]),
);
