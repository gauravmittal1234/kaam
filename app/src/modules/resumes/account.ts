import { registerEraseStep, runForPerson } from '@/modules/account-deletion';
import { getPorts } from '@/ports/registry';
import { listFileKeys } from './queries';

const PAGES = '(SELECT id FROM resume_pages WHERE user_id = $1)';

/** A deleted account: the public files and the photos first, while their names are still on record, then every row. */
registerEraseStep('resumes', async ({ userId }) => {
  for (const key of await listFileKeys(userId)) await getPorts().storage.remove(key);
  await runForPerson(userId, [
    `DELETE FROM resume_page_addresses WHERE page_id IN ${PAGES}`,
    'DELETE FROM resume_pages WHERE user_id = $1',
    'DELETE FROM resume_settings WHERE user_id = $1',
    'DELETE FROM linkedin_makeovers WHERE user_id = $1',
  ]);
});
