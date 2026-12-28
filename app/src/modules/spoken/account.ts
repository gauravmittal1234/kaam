import { sqlPool } from '@/lib/db/tx';
import { registerEraseStep, runForPerson } from '@/modules/account-deletion';
import { getPorts } from '@/ports/registry';

/** A deleted account: the recordings first, so that one that would not go is still named. */
registerEraseStep('spoken', async ({ userId }) => {
  const { rows } = await sqlPool().query<{ key: string }>(
    `SELECT a.storage_key AS key FROM spoken_answers a JOIN spoken_sets s ON s.id = a.spoken_set_id
     WHERE s.user_id = $1 AND a.storage_key IS NOT NULL`,
    [userId],
  );
  for (const { key } of rows) await getPorts().storage.remove(key);
  await runForPerson(userId, [
    'DELETE FROM spoken_answers WHERE spoken_set_id IN (SELECT id FROM spoken_sets WHERE user_id = $1)',
    'DELETE FROM spoken_sets WHERE user_id = $1',
  ]);
});
