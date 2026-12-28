import { getLogger } from '@/lib/logger';
import { getPorts } from '@/ports/registry';
import { forgetSound } from './queries';

/** The folder every recording of an answer is in, and nothing else. */
export const FOLDER = 'spoken';

/** Delete recordings now. One that will not go stays named, and the upkeep run tries again. */
export async function dropSound(keys: string[]): Promise<void> {
  for (const key of keys) {
    try {
      await getPorts().storage.remove(key);
      await forgetSound(key);
    } catch (error) {
      getLogger().warn('spoken.sound_not_deleted', { err: error });
    }
  }
}
