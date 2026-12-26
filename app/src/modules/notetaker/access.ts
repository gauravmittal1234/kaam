import { getConfig } from '@/lib/config';
import { sqlPool, type Sql } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { loadPerson, type PersonRow } from './queries';

/**
 * Interview notes belong to the candidate who made them and to nobody else. Every function
 * a person can reach starts here, and `wall.test.ts` checks that no hiring-side, public or
 * other code can reach the module or its tables.
 */
export async function assertCandidate(userId: number, tx: Sql = sqlPool()): Promise<PersonRow> {
  const person = await loadPerson(userId, tx);
  if (person?.kind !== 'candidate') throw errors.forbidden();
  return person;
}

/** Without an AI there is nothing to do with a recording, so none is taken. */
export const isNotetakerOn = (): boolean => getConfig().adapters.llm !== 'off';

export const NOTETAKER_OFF =
  'Interview notes are not switched on for this copy of Rolish yet, so nothing can be recorded.';
