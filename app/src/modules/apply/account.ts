import { registerEraseStep, runForPerson } from '@/modules/account-deletion';
import { getPorts } from '@/ports/registry';
import { loadUsualKeys } from './profile-queries';

/** A deleted account: the resumes made for jobs, the answers, the job sites and what they brought. */
registerEraseStep('apply', async ({ userId }) => {
  for (const key of await loadUsualKeys(userId)) await getPorts().storage.remove(key);
  await runForPerson(userId, [
    'DELETE FROM apply_profile_resumes WHERE user_id = $1',
    'DELETE FROM form_answers WHERE user_id = $1',
    'DELETE FROM apply_site_choices WHERE user_id = $1',
    'DELETE FROM apply_tasks WHERE user_id = $1',
    'DELETE FROM site_mail_seen WHERE user_id = $1',
    'DELETE FROM site_receipts WHERE user_id = $1',
    'DELETE FROM job_finds WHERE user_id = $1',
    'DELETE FROM job_sites WHERE user_id = $1',
    'DELETE FROM apply_settings WHERE user_id = $1',
    'DELETE FROM ready_applications WHERE user_id = $1',
  ]);
});
