import { sqlPool } from '@/lib/db/tx';
import { registerEraseStep, runForPerson } from '@/modules/account-deletion';
import { getPorts } from '@/ports/registry';
import { erasePay } from './private-pay';

const PROFILES = '(SELECT id FROM candidate_profiles WHERE user_id = $1)';

/** A deleted account: files first, so that a file that could not be removed still has its name on record. */
registerEraseStep('profile', async ({ userId }) => {
  const { rows } = await sqlPool().query<{ key: string }>(
    `SELECT storage_key AS key FROM resume_files WHERE user_id = $1
     UNION SELECT text_storage_key FROM resume_files WHERE user_id = $1 AND text_storage_key IS NOT NULL
     UNION SELECT storage_key FROM voice_intros WHERE user_id = $1`,
    [userId],
  );
  for (const { key } of rows) await getPorts().storage.remove(key);
  await erasePay(userId);
  await runForPerson(userId, [
    `DELETE FROM candidate_preference_items WHERE candidate_preference_id IN
       (SELECT id FROM candidate_preferences WHERE user_id = $1)`,
    'DELETE FROM candidate_preferences WHERE user_id = $1',
    `DELETE FROM experience_highlights WHERE experience_entry_id IN
       (SELECT id FROM experience_entries WHERE candidate_profile_id IN ${PROFILES})`,
    `DELETE FROM experience_entries WHERE candidate_profile_id IN ${PROFILES}`,
    `DELETE FROM education_entries WHERE candidate_profile_id IN ${PROFILES}`,
    `DELETE FROM candidate_skills WHERE candidate_profile_id IN ${PROFILES}`,
    'DELETE FROM candidate_profiles WHERE user_id = $1',
    'DELETE FROM resume_files WHERE user_id = $1',
    'DELETE FROM voice_intros WHERE user_id = $1',
  ]);
});
