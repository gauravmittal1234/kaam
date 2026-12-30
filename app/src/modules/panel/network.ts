import { errors } from '@/lib/errors';
import {
  connectionMessage,
  findConnectionByAddress,
  listConnectionsAtCompany,
  listConnectionsAtNamed,
  safeLinkedInUrl,
  savePersonByAddress,
} from '@/modules/network';
import type { JobView, MessageRequest, MessageResponse, SavePersonRequest } from './contract';

/**
 * The only file of the panel that reads the candidate's own network. Those are other people's
 * personal data: it hands out what the candidate's own browser shows them, and nothing more.
 */

/** Who they know at a company on Rolish, or at one that only the page names. */
export async function knownAt(
  userId: number,
  companyId: number | null,
  companyName: string,
): Promise<JobView['known']> {
  const known =
    companyId === null
      ? await listConnectionsAtNamed(userId, companyName)
      : await listConnectionsAtCompany(userId, companyId);
  return {
    total: known.total,
    people: known.people.slice(0, 3).map(({ name, position }) => ({ name, position })),
  };
}

export { isSameCompany } from '@/modules/network';

/** The one form a profile address is kept in. */
export function profileAddress(text: string): string {
  const address = safeLinkedInUrl(text);
  if (!address) throw errors.validation('That is not the address of a LinkedIn profile.');
  return address;
}

export const findInNetwork = (userId: number, address: string) =>
  findConnectionByAddress(userId, address);

export async function saveInNetwork(userId: number, input: SavePersonRequest): Promise<void> {
  const { profileUrl, ...typed } = input;
  await savePersonByAddress(userId, profileUrl, typed);
}

/** The most LinkedIn takes with a connection request. */
const NOTE_MAX = 300;

/** A short note for a connection request and a longer message, in fixed sentences: no AI. */
export function words(
  fullName: string,
  relation: MessageRequest['relation'],
  role: { title: string; companyName: string } | null,
): MessageResponse {
  const firstName = fullName.trim().split(/\s+/)[0] ?? '';
  const isInside = relation === 'word_in' || relation === 'network';
  const job = role && `the ${role.title} role at ${role.companyName}`;
  if (isInside) {
    const note = job
      ? `Hi ${firstName}, I am applying for ${job} and would value a short word with someone on the inside. Happy to connect.`
      : `Hi ${firstName}, I came across your profile while looking for my next role and would like to stay in touch.`;
    return {
      note: fits(note, firstName),
      message: connectionMessage({ firstName, role, kind: 'referral' }),
    };
  }
  if (!job) {
    const note = `Hi ${firstName}, I am looking for my next role and would like to stay in touch in case your team is hiring.`;
    return {
      note: fits(note, firstName),
      message: connectionMessage({ firstName, role, kind: 'advice' }),
    };
  }
  return {
    note: fits(
      `Hi ${firstName}, I saw ${job} and I am putting together a short case study for it. I would like to send it to you directly.`,
      firstName,
    ),
    message: `Hi ${firstName}, I saw ${job}. I have written a short case study on how I would start in the role, with my resume. May I send it to you here, or is there a better address? Thank you for your time.`,
  };
}

const fits = (note: string, firstName: string) =>
  note.length <= NOTE_MAX
    ? note
    : `Hi ${firstName}, I am interested in a role on your team and would like to connect.`.slice(
        0,
        NOTE_MAX,
      );
