import { registerEraseStep, runForPerson } from '@/modules/account-deletion';

/** A deleted account: kept searches, followed companies, and the settings of their email. */
registerEraseStep('job-search', ({ userId }) =>
  runForPerson(userId, [
    'DELETE FROM job_searches WHERE user_id = $1',
    'DELETE FROM company_follows WHERE user_id = $1',
    'DELETE FROM job_mail_days WHERE user_id = $1',
    'DELETE FROM job_mail_settings WHERE user_id = $1',
  ]),
);
