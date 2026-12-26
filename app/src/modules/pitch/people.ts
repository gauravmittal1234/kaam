import { z } from 'zod';
import { getConfig } from '@/lib/config';
import { errors } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import type { CompanyRecord } from '@/modules/companies';
import type { CompanyResearch } from '@/modules/research';
import type { RoleDetail } from '@/modules/roles';
import { getPorts } from '@/ports/registry';
import { findDoNotContact, upsertDoNotContact, type NewRecipient } from './queries';
import { findCareersInbox, findContactsInPosting } from './recipients';

/**
 * Finding the people a pitch could go to. A name comes only from the job post or from the
 * candidate; an address from the job post, the company's own pages, the candidate, or the
 * email finder (labelled as such). Nothing here ever makes up a name or an address.
 */

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(255)
  .regex(/^[a-z0-9][a-z0-9._%+-]{0,63}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/);

const domainSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(255)
  .regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/);

/** Whether Rolish can write to this address at all: the one strict form every check agrees on. */
export function isSendableAddress(email: string): boolean {
  return emailSchema.safeParse(email).success;
}

/**
 * An address as the same mailbox is known under any "+tag": lower case, tag removed.
 * `farah+jobs@x.example` and `farah@x.example` reach one person.
 */
export function mailboxOf(email: string): string {
  return email
    .trim()
    .toLowerCase()
    .replace(/\+[^@]*@/, '@');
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

/** Add an address or a whole domain to the do-not-contact list. Adding it twice is harmless. */
export async function addDoNotContact(input: {
  kind: 'address' | 'domain';
  value: string;
  reason: string;
}): Promise<void> {
  const value = (input.kind === 'address' ? emailSchema : domainSchema).safeParse(input.value);
  const reason = z.string().trim().min(1).max(200).safeParse(input.reason);
  if (!value.success || !reason.success) {
    throw errors.validation('Give a valid address or domain, and a reason.');
  }
  await upsertDoNotContact(
    { kind: input.kind, value: value.data, reason: reason.data },
    new Date(),
  );
}

/** A work address for a named person from the email finder, or null. Never throws. */
export async function findWorkEmail(
  fullName: string,
  companyDomain: string | null,
): Promise<Pick<
  NewRecipient,
  'email' | 'emailSource' | 'emailConfidence' | 'isEmailVerified'
> | null> {
  if (!companyDomain || getConfig().adapters.emailFinder === 'off') return null;
  try {
    const found = await getPorts().emailFinder.findWorkEmail({ fullName, companyDomain });
    const email = emailSchema.safeParse(found?.email);
    if (!found || !email.success) return null;
    return {
      email: email.data,
      emailSource: 'finder',
      emailConfidence: found.confidence,
      isEmailVerified: found.isVerified === true,
    };
  } catch (error) {
    getLogger().warn('pitch.email_finder_failed', { err: error });
    return null;
  }
}

/**
 * The recipients the sources themselves give: people the job post labels, and a careers
 * inbox printed in the post or on the company's own pages. Addresses on the do-not-contact
 * list are left out.
 */
export async function discoverRecipients(
  role: RoleDetail,
  company: CompanyRecord | null,
  research: CompanyResearch | null,
): Promise<NewRecipient[]> {
  const domain = company?.websiteDomain ?? null;
  const found: NewRecipient[] = [];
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
    const looked =
      contact.email === null && contact.fullName
        ? await findWorkEmail(contact.fullName, domain)
        : null;
    found.push({
      type: contact.type,
      fullName: contact.fullName,
      nameSource: 'job_post',
      email: contact.email ?? looked?.email ?? null,
      emailSource: contact.email ? 'job_post' : (looked?.emailSource ?? null),
      emailConfidence: looked?.emailConfidence ?? null,
      isEmailVerified: looked?.isEmailVerified ?? false,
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
        allowed.push({ ...recipient, email: null, emailSource: null, emailConfidence: null });
      }
      continue;
    }
    allowed.push(recipient);
  }
  return allowed;
}

export const recipientInputSchema = z.object({
  type: z.enum(['hiring_manager', 'recruiter', 'founder']),
  fullName: z
    .string()
    .trim()
    .min(2, 'Enter the person’s name.')
    .max(120, 'That name is too long.')
    .regex(/^[\p{L}\p{M}][\p{L}\p{M} .'’-]*$/u, 'Enter a name using letters only.'),
  email: z
    .union([z.literal(''), emailSchema])
    .nullish()
    .transform((value) => value || null),
});
