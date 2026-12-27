import { listMatchedRoles } from '@/modules/matching';
import {
  connectionMessage,
  findConnectionByAddress,
  getConnection,
  isSameCompany,
  savePersonByAddress,
} from '@/modules/network';
import { getPitchIdsForRoles } from '@/modules/pitch';
import { LIMITS, type MessageRequest, type PersonResponse, type SaveRequest } from './contract';
import { PanelError } from './failure';

/**
 * What the panel shows beside a LinkedIn profile: who this is in the candidate's own network,
 * and the candidate's own matches at that company. The network module checks the account.
 */

type Person = NonNullable<Awaited<ReturnType<typeof findConnectionByAddress>>>;

async function matchesAt(userId: number, companyName: string | null) {
  const matches = await listMatchedRoles(userId);
  return {
    // By name, as the candidate typed it: every name suggested below finds its own matches.
    here: companyName ? matches.filter((role) => isSameCompany(role.companyName, companyName)) : [],
    companies: [...new Set(matches.map((role) => role.companyName))].slice(0, LIMITS.companies),
  };
}

async function show(userId: number, person: Person | null): Promise<PersonResponse> {
  const { here, companies } = await matchesAt(userId, person?.companyName ?? null);
  const jobs = here.slice(0, LIMITS.jobs);
  const pitches = await getPitchIdsForRoles(
    userId,
    jobs.map((role) => role.roleId),
  );
  return {
    person: person && {
      id: person.id,
      name: person.name,
      firstName: person.firstName,
      companyName: person.companyName,
      position: person.position,
    },
    jobs: jobs.map(({ roleId, title, companyName }) => ({
      roleId,
      title,
      companyName,
      pitchId: pitches.get(roleId) ?? null,
    })),
    companies,
  };
}

export async function lookUpPerson(userId: number, profileUrl: string): Promise<PersonResponse> {
  return show(userId, await findConnectionByAddress(userId, profileUrl));
}

export async function savePerson(userId: number, input: SaveRequest): Promise<PersonResponse> {
  const { profileUrl, ...typed } = input;
  return show(userId, await savePersonByAddress(userId, profileUrl, typed));
}

/** The words to copy. The candidate sends them; Rolish and the panel never do. */
export async function writeMessage(
  userId: number,
  { personId, kind, roleId }: MessageRequest,
): Promise<{ text: string }> {
  const person = await getConnection(userId, personId);
  if (!person) throw new PanelError('not_found', 'That person is no longer in your network.');
  let role = null;
  if (roleId !== null) {
    const { here } = await matchesAt(userId, person.companyName);
    role = here.find((match) => match.roleId === roleId);
    if (!role) throw new PanelError('not_found', 'That job is no longer in your matches.');
  }
  return { text: connectionMessage({ firstName: person.firstName, role, kind }) };
}
