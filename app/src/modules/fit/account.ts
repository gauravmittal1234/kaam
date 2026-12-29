import { registerEraseStep, runForPerson } from '@/modules/account-deletion';
import { getPorts } from '@/ports/registry';
import { listFileKeys } from './queries';

/** A deleted account: the files while their names are still on record, then every page and visit. */
registerEraseStep('fit', async ({ userId }) => {
  for (const key of await listFileKeys(userId)) await getPorts().storage.remove(key);
  await runForPerson(userId, [
    'DELETE FROM fit_page_views WHERE page_id IN (SELECT id FROM fit_pages WHERE user_id = $1)',
    'DELETE FROM fit_pages WHERE user_id = $1',
    'DELETE FROM fit_runs WHERE user_id = $1',
  ]);
});
