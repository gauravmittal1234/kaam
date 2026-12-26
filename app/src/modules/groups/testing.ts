import { getPool } from '@/lib/db';
import { createTestUser } from '@/test/users';
import { createGroup, createInvite, joinWithInvite } from './index';

/** Shared set-up for the groups tests. Fictional people only. */

export const T0 = new Date('2026-12-26T06:00:00Z');
export const hoursAfter = (hours: number) => new Date(T0.getTime() + hours * 3_600_000);
export const daysAfter = (days: number) => hoursAfter(days * 24);

export async function rejection(
  work: Promise<unknown>,
): Promise<{ code?: string; message: string }> {
  try {
    await work;
  } catch (error) {
    return error as { code?: string; message: string };
  }
  throw new Error('did not throw');
}

export async function candidate(label: string, name: string | null): Promise<number> {
  const id = await createTestUser(label);
  await getPool().query('UPDATE users SET display_name = $2 WHERE id = $1', [id, name]);
  return id;
}

export async function memberIdOf(groupId: number, userId: number): Promise<number> {
  const { rows } = await getPool().query<{ id: number }>(
    'SELECT id FROM group_members WHERE group_id = $1 AND user_id = $2',
    [groupId, userId],
  );
  return (rows[0] as { id: number }).id;
}

export interface World {
  asha: number;
  ben: number;
  chitra: number;
  /** A candidate who is in no group of Asha's. */
  dev: number;
  hira: number;
  groupId: number;
  token: string;
}

/** An invite-only group owned by Asha with Ben and Chitra in it; Dev outside; Hira on the hiring side.
 * The prefix keeps a second world in one database apart from the first. */
export async function makeWorld(prefix = ''): Promise<World> {
  const asha = await candidate(`${prefix}asha`, 'Asha Sample');
  const ben = await candidate(`${prefix}ben`, 'Ben Example');
  const chitra = await candidate(`${prefix}chitra`, 'Chitra Specimen');
  const dev = await candidate(`${prefix}dev`, 'Dev Stranger');
  const hira = await createTestUser(`${prefix}hira`, 'hiring');
  const { groupId } = await createGroup(
    asha,
    {
      name: 'Product managers, Bengaluru',
      description: '',
      topics: ['product'],
      joinMode: 'invite',
    },
    { now: T0 },
  );
  const { token } = await createInvite(asha, groupId, {}, { now: T0 });
  await joinWithInvite(ben, token, { now: T0 });
  await joinWithInvite(chitra, token, { now: T0 });
  return { asha, ben, chitra, dev, hira, groupId, token };
}
