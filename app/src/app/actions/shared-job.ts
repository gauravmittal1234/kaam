'use server';

import { clearSharedJob, readSharedJob, sharedJobPath } from '@/lib/auth';

/** The job somebody came for, once their first run is done. Asked for once, then forgotten. */
export async function takeSharedJobAction(): Promise<string | null> {
  const id = await readSharedJob();
  if (id === null) return null;
  await clearSharedJob();
  return sharedJobPath(id);
}
