import { z } from 'zod';
import { getLogger } from '@/lib/logger';
import type { CompanyRecord } from '@/modules/companies';
import type { CompanyResearch } from '@/modules/research';
import type { RoleDetail } from '@/modules/roles';
import { listPeopleToWriteTo } from '@/modules/saved-jobs';
import { getPorts } from '@/ports/registry';
import { domainSchema, emailSchema, personNameSchema } from './address';
import {
  findPeopleForRole,
  isFinderOn,
  storedPersonNamed,
  type CompanyRef,
} from './company-people';
import type { CompanyPerson } from './company-people-queries';
import { typesToFind, type Choice, type FoundType } from './finder-rules';
import { findDoNotContact, type NewRecipient } from './queries';
import { findCareersInbox, findContactsInPosting } from './recipients';
import type { SizeTier } from './schema';

/**
 * Finding the people a pitch could go to. A name comes only from the job post, the candidate
 * or the email finder; an address from one of these or the company's own pages. Each is
 * labelled with where it came from. Nothing here ever makes up a name or an address.
 */

/** Whether Rolish can write to this address at all: the one strict form every check agrees on. */
export function isSendableAddress(email: string): boolean {
  return emailSchema.safeParse(email).success;
}

/**
 * Whether this address, or its domain, is on the do-not-contact list. An address that
 * cannot be read is treated as listed: the domain is still looked up when there is one, and
 * with no domain to look up the answer is "do not write".
 */
export async function isDoNotContact(email: string): Promise<boolean> {
  const address = email.trim().toLowerCase();
  const at = address.lastIndexOf('@');
  const host = at > 0 ? address.slice(at + 1) : '';
  if (!domainSchema.safeParse(host).success || /[\s<>,;]/.test(address)) return true;
  return (await findDoNotContact(address)) !== null;
}

type FoundAddress = Pick<
  NewRecipient,
  | 'email'
  | 'emailSource'
  | 'emailConfidence'
  | 'isEmailVerified'
  | 'emailProvenance'
  | 'foundSourceUrl'
>;

const addressOf = (person: CompanyPerson): FoundAddress => ({
  email: person.email,
  emailSource: 'finder',
  emailConfidence: person.confidence,
  isEmailVerified: person.isVerified,
  emailProvenance: person.provenance,
  foundSourceUrl: person.sourceUrl,
});

/** A person the finder named, as a recipient of a pitch. */
export const foundRecipient = (
  type: FoundType,
  { person, reason }: Choice<CompanyPerson>,
): NewRecipient => ({
  type,
  fullName: person.fullName,
  nameSource: 'finder',
  foundReason: reason.slice(0, 300),
  ...addressOf(person),
});

/** A work address for a named person from the email finder, or null. Never throws. */
export async function findWorkEmail(
  fullName: string,
  company: CompanyRef | null,
): Promise<FoundAddress | null> {
  if (!company?.websiteDomain || !isFinderOn()) return null;
  try {
    const known = await storedPersonNamed(company, fullName);
    if (known) return addressOf(known);
    const found = await getPorts().emailFinder.findWorkEmail({
      fullName,
      companyDomain: company.websiteDomain,
    });
    const email = emailSchema.safeParse(found?.email);
    if (!found || !email.success) return null;
    return {
      email: email.data,
      emailSource: 'finder',
      emailConfidence: found.confidence,
      isEmailVerified: found.isVerified === true,
      emailProvenance: found.provenance ?? null,
      foundSourceUrl: found.sourceUrl ?? null,
    };
  } catch (error) {
    getLogger().warn('pitch.email_finder_failed', { err: error });
    return null;
  }
}

/**
 * The people the finder names for the places the sources leave open. Never throws: without
 * them a pitch is what it was before there was a finder.
 */
async function findOpenPlaces(
  role: RoleDetail,
  company: CompanyRecord | null,
  tier: SizeTier | null,
  given: NewRecipient[],
  signal: AbortSignal | undefined,
): Promise<NewRecipient[]> {
  if (!company || !isFinderOn()) return [];
  const types = typesToFind(tier).filter((type) => !given.some((item) => item.type === type));
  try {
    const { choices } = await findPeopleForRole({
      role,
      company,
      tier,
      types,
      taken: given.flatMap((item) => item.email ?? []),
      signal,
    });
    return types.flatMap((type) => {
      const best = choices[type]?.[0];
      return best ? [foundRecipient(type, best)] : [];
    });
  } catch (error) {
    getLogger().warn('pitch.people_finder_failed', { err: error });
    return [];
  }
}

/**
 * The people the candidate put on the job, as recipients: one for each place. Somebody who can
 * put in a word is not one, and an address goes through the same do-not-contact check below.
 */
async function peopleOnJob(
  userId: number,
  roleId: number,
  company: CompanyRecord | null,
): Promise<NewRecipient[]> {
  const people: NewRecipient[] = [];
  for (const person of await listPeopleToWriteTo(userId, roleId)) {
    if (person.relation === 'word_in' || people.some(({ type }) => type === person.relation)) {
      continue;
    }
    const looked = person.email ? null : await findWorkEmail(person.name, company);
    people.push({
      type: person.relation,
      fullName: person.name,
      nameSource: 'candidate',
      email: person.email ?? looked?.email ?? null,
      emailSource: person.email ? person.emailSource : (looked?.emailSource ?? null),
      emailConfidence: looked?.emailConfidence ?? null,
      isEmailVerified: looked?.isEmailVerified ?? false,
      emailProvenance: looked?.emailProvenance ?? null,
      foundSourceUrl: looked?.foundSourceUrl ?? null,
    });
  }
  return people;
}

/**
 * Who a pitch could go to. First what the sources themselves give: people the job post
 * labels, and a careers inbox printed in the post or on the company's own pages. The email
 * finder is asked only for the places they leave open. Addresses on the do-not-contact list
 * are left out.
 */
export async function discoverRecipients(
  role: RoleDetail,
  company: CompanyRecord | null,
  research: CompanyResearch | null,
  options: { userId?: number; tier?: SizeTier | null; signal?: AbortSignal | undefined } = {},
): Promise<NewRecipient[]> {
  const domain = company?.websiteDomain ?? null;
  // Whom the candidate put on the job comes first: they know who hires for it.
  const found: NewRecipient[] = options.userId
    ? await peopleOnJob(options.userId, role.id, company)
    : [];
  for (const contact of findContactsInPosting(role.descriptionText, domain)) {
    if (contact.type === 'careers_inbox') {
      found.push({
        type: 'careers_inbox',
        fullName: null,
        email: contact.email,
        nameSource: null,
        emailSource: 'job_post',
      });
      continue;
    }
    if (found.some(({ type }) => type === contact.type)) continue;
    const looked =
      contact.email === null && contact.fullName
        ? await findWorkEmail(contact.fullName, company)
        : null;
    found.push({
      type: contact.type,
      fullName: contact.fullName,
      nameSource: 'job_post',
      email: contact.email ?? looked?.email ?? null,
      emailSource: contact.email ? 'job_post' : (looked?.emailSource ?? null),
      emailConfidence: looked?.emailConfidence ?? null,
      isEmailVerified: looked?.isEmailVerified ?? false,
      emailProvenance: looked?.emailProvenance ?? null,
      foundSourceUrl: looked?.foundSourceUrl ?? null,
    });
  }
  if (!found.some((recipient) => recipient.type === 'careers_inbox')) {
    const pages = [...(research?.pages ?? [])].sort(
      (a, b) => Number(b.kind === 'careers') - Number(a.kind === 'careers'),
    );
    const inbox = findCareersInbox(
      pages.flatMap((page) => page.emails),
      domain,
    );
    if (inbox) {
      found.push({
        type: 'careers_inbox',
        fullName: null,
        email: inbox,
        nameSource: null,
        emailSource: 'company_site',
      });
    }
  }
  const allowed: NewRecipient[] = [];
  for (const recipient of found) {
    if (recipient.email && (await findDoNotContact(recipient.email))) {
      // A person stays, without the address; an inbox is nothing without it.
      if (recipient.fullName) {
        allowed.push({
          type: recipient.type,
          fullName: recipient.fullName,
          nameSource: recipient.nameSource,
          email: null,
          emailSource: null,
        });
      }
      continue;
    }
    allowed.push(recipient);
  }
  return [
    ...allowed,
    ...(await findOpenPlaces(role, company, options.tier ?? null, allowed, options.signal)),
  ];
}

export const recipientInputSchema = z.object({
  type: z.enum(['hiring_manager', 'recruiter', 'founder']),
  fullName: personNameSchema,
  email: z
    .union([z.literal(''), emailSchema])
    .nullish()
    .transform((value) => value || null),
});
