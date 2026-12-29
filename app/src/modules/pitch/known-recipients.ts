import { choicesAmong, storedAt } from './company-people';
import { typesToFind } from './finder-rules';
import { loadRecipientsByRole, loadUnwantedAmong } from './queries';
import {
  findCareersInbox,
  findContactsInPosting,
  onDomain,
  planRecipients,
  tierForSizeBand,
} from './recipients';
import type { RecipientType, SizeTier } from './schema';

/** A role as far as the question "who would a pitch go to" needs it. */
export interface RoleToReach {
  roleId: number;
  companyId: number;
  title: string;
  department: string | null;
  descriptionText: string;
  isDirect: boolean;
  websiteDomain: string | null;
  sizeBand: string | null;
  /** Addresses on the company's own pages, those of its careers page first. */
  siteEmails: string[];
}

export interface KnownRecipient {
  type: RecipientType;
  fullName: string | null;
  email: string;
}

/** To, then the copy, of the first email. Empty when no address is known. */
export interface KnownFirst {
  /** The caller's own drafted pitch for the role, whose people these are. */
  pitchId: number | null;
  first: KnownRecipient[];
}

type Candidate = {
  id: number;
  type: RecipientType;
  fullName: string | null;
  email: string | null;
  isPutFirst?: boolean;
};

/**
 * Who the first email of a pitch for each of these roles would go to, as far as is known: the
 * people on the caller's own pitch, or else what drafting would find in the job post, on the
 * pages already read and among the people already found. Reads what is stored: no search, no
 * network, no AI, and the same few queries however many roles there are.
 */
export async function knownRecipients(
  userId: number,
  roles: RoleToReach[],
  now: Date,
): Promise<Map<number, KnownFirst>> {
  const [own, found] = await Promise.all([
    loadRecipientsByRole(
      userId,
      roles.map((role) => role.roleId),
    ),
    storedAt([...new Set(roles.map((role) => role.companyId))], now),
  ]);
  const gathered = roles.map((role) => {
    const pitch = own.get(role.roleId);
    // Their own pitch is planned with what is kept on it, so this says the same people.
    const tier: SizeTier | null = pitch ? pitch.sizeTier : tierForSizeBand(role.sizeBand);
    return { role, pitch, tier, people: pitch?.people ?? fromSources(role) };
  });
  const unwanted = await loadUnwantedAmong(
    gathered.flatMap(({ people }) => people.flatMap((person) => person.email ?? [])),
  );
  return new Map(
    gathered.map(({ role, pitch, tier, people }) => {
      const allowed: Candidate[] = people.filter(
        (person) => person.email !== null && !unwanted.has(person.email),
      );
      if (!pitch) {
        const there = (found.get(role.companyId) ?? []).filter((person) =>
          onDomain(person.email, role.websiteDomain),
        );
        // A person the post names keeps their place, also while their address is not known.
        const open = typesToFind(tier).filter((type) => !people.some((one) => one.type === type));
        for (const type of open) {
          const taken = allowed.flatMap((person) => person.email ?? []);
          const best = choicesAmong(there, { type, role, tier, taken })[0]?.person;
          if (best) {
            allowed.push({
              id: -allowed.length - 1,
              type,
              fullName: best.fullName,
              email: best.email,
            });
          }
        }
      }
      const plan = planRecipients(tier, allowed, role.isDirect);
      const first = [plan.to, plan.cc].flatMap((person) =>
        person?.email
          ? [{ type: person.type, fullName: person.fullName, email: person.email }]
          : [],
      );
      return [role.roleId, { pitchId: pitch?.pitchId ?? null, first }];
    }),
  );
}

function fromSources(role: RoleToReach): Candidate[] {
  const people = findContactsInPosting(role.descriptionText, role.websiteDomain);
  if (!people.some((person) => person.type === 'careers_inbox')) {
    const email = findCareersInbox(role.siteEmails, role.websiteDomain);
    if (email) people.push({ type: 'careers_inbox', fullName: null, email });
  }
  return people.map((person, index) => ({ id: index + 1, ...person }));
}
