import type { User } from '@/lib/db/schema';
import { getLogger } from '@/lib/logger';
import { recordFriendJoined } from './invites';
import { PITCH_LANDING, recordPitchArrival } from './pitch-door';
import { recordShareArrival } from './role-share';

/** What a browser carried here, each a code from a link and nothing personal. */
export interface CameBy {
  pitch?: string;
  share?: string;
  friend?: string;
}

/**
 * Somebody signed in with one of these in hand. Notes what brought them, and says where to go
 * when that is not their home: always one of two paths written here, never one from outside.
 * Signing in never fails because of it.
 */
export async function settleCameBy(
  user: Pick<User, 'id' | 'kind' | 'isWorkEmailVerified'>,
  came: CameBy,
  isNew: boolean,
  { now = new Date() }: { now?: Date } = {},
): Promise<string | null> {
  try {
    if (user.kind === 'hiring') {
      if (!(await recordPitchArrival(user.id, came.pitch, { now }))) return null;
      return user.isWorkEmailVerified ? PITCH_LANDING : '/hiring/verify';
    }
    await recordShareArrival(user.id, came.share, { now });
    if (isNew) await recordFriendJoined(user.id, came.friend, { now });
  } catch (error) {
    getLogger().warn('growth.came_by_failed', { err: error });
  }
  return null;
}
