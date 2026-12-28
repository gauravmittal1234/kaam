import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { inSqlTransaction, lockKey } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { getConfirmedProfile, type ConfirmedProfile } from '@/modules/profile';
import { FIELD_MAX, KNOWN_FROM, MAX_CONNECTIONS_KEPT } from './constants';
import * as q from './queries';
import { assertCandidate, readCompany, tidy, view, type ConnectionView } from './service';

/**
 * People the candidate names themself, without LinkedIn's file: a name, where they work and
 * how they know them. Nothing is looked up about them and no address is asked for or guessed.
 */

/** The candidate's own employers and colleges, from the profile they confirmed. */
export interface Places {
  work: string[];
  college: string[];
}

export function placesOf(
  profile: Pick<ConfirmedProfile, 'experience' | 'education'> | null,
): Places {
  const once = (names: string[]) => [...new Set(names.map(tidy).filter(Boolean))];
  return {
    work: once((profile?.experience ?? []).map((job) => job.company)),
    college: once((profile?.education ?? []).map((school) => school.institution)),
  };
}

const inputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(FIELD_MAX.name * 2),
  company: z.unknown(),
  knownFrom: z.enum(KNOWN_FROM),
  knownAt: z.string().max(300).nullish(),
});

/**
 * Add one person. Somebody of the same name at the same company is not added twice: how the
 * candidate knows them is written down on the one who is there.
 */
export async function addKnownPerson(userId: number, input: unknown): Promise<ConnectionView> {
  await assertCandidate(userId);
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    throw errors.validation(
      field === 'knownFrom' ? 'Choose how you know them.' : 'Type this person’s name.',
    );
  }
  const [firstName = '', ...rest] = tidy(parsed.data.name).split(' ');
  const lastName = rest.join(' ').slice(0, FIELD_MAX.name);
  if (!firstName) throw errors.validation('Type this person’s name.');
  if (firstName.length > FIELD_MAX.name) throw errors.validation('That name is too long.');
  const company = readCompany(parsed.data.company);
  const { knownFrom } = parsed.data;
  // Only a place that stands in their own profile: this is no field for notes about people.
  const places = placesOf(await getConfirmedProfile(userId));
  const own = knownFrom === 'work' ? places.work : knownFrom === 'college' ? places.college : [];
  const knownAt = own.find((place) => place === parsed.data.knownAt) ?? null;

  return inSqlTransaction(async (tx) => {
    await lockKey(tx, `network:user:${userId}`);
    const name = `${firstName} ${lastName}`.trim().toLowerCase();
    const held = (await q.loadHeldPeople(tx, userId)).find(
      (person) =>
        person.companyKey === company.key &&
        `${person.firstName} ${person.lastName}`.trim().toLowerCase() === name,
    );
    if (held) {
      await q.updateKnown(tx, userId, held.id, knownFrom, knownAt?.slice(0, 200) ?? null);
      return view((await q.loadOne(userId, held.id, tx)) as q.ConnectionRow);
    }
    if ((await q.countConnections(userId, tx)) >= MAX_CONNECTIONS_KEPT) {
      throw errors.validation(
        `You have ${MAX_CONNECTIONS_KEPT.toLocaleString('en-IN')} connections, the most Rolish keeps.`,
      );
    }
    const id = await q.insertKnown(tx, userId, {
      matchKey: `by-hand:${randomUUID()}`,
      firstName,
      lastName,
      company,
      knownFrom,
      knownAt: knownAt?.slice(0, 200) ?? null,
    });
    return view((await q.loadOne(userId, id, tx)) as q.ConnectionRow);
  });
}
