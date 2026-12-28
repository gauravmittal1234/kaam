import { createHash } from 'node:crypto';
import { z } from 'zod';
import { recordAudit } from '@/lib/audit';
import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db';
import { errors } from '@/lib/errors';
import { readInput, typedText } from '@/lib/typed-text';
import {
  findCompanyToWriteTo,
  getCompany,
  loadCompanyStanding,
  savePrivateCompany,
  searchReviewedCompanies,
} from '@/modules/companies';
import { PITCH_ON_HOLD, SIZE_TIERS, isPitchDraftingOn, startPitch } from '@/modules/pitch';
import { getConfirmedProfile } from '@/modules/profile';
import { savePrivateRole } from '@/modules/roles';
import { getPorts } from '@/ports/registry';
import { WebResearchError } from '@/ports/web-research';
import { websiteDomainOf } from './save';
import type { CompanyChoice } from './types';

/** Writing to a company that has posted no job. */

const SHOWN = 8;

export async function searchCompanies(text: string): Promise<CompanyChoice[]> {
  return searchReviewedCompanies(readInput(typedText(120, 'the name'), text), SHOWN);
}

const line = (max: number, what: string) =>
  typedText(max, what).transform((text) => text.replace(/\s+/g, ' '));

const directSchema = z.object({
  /** One of ours. Left out when the candidate gives a name and a website. */
  companyId: z.number().int().positive().nullable().default(null),
  company: line(120, 'the company name').default(''),
  website: line(300, 'the website').default(''),
  work: line(100, 'the kind of work').pipe(
    z.string().min(3, 'Say what kind of work you would do there.'),
  ),
  /** Null: they do not know. */
  sizeTier: z.enum(SIZE_TIERS).nullable().default(null),
});

/** The company's site must open before a pitch is started: everything it says comes from there. */
async function assertReadable(domain: string, signal: AbortSignal | undefined): Promise<void> {
  if (getConfig().adapters.webResearch === 'off') {
    throw errors.conflict('Reading company websites is switched off right now. Try again later.');
  }
  const web = getPorts().webResearch;
  let failure: unknown;
  for (const host of [domain, `www.${domain}`]) {
    try {
      await web.fetchPage({ url: `https://${host}/`, allowedDomain: domain, signal });
      return;
    } catch (error) {
      if (!(error instanceof WebResearchError)) throw error;
      failure = error;
      if (error.kind === 'blocked_by_robots') break;
    }
  }
  const isRefused =
    failure instanceof WebResearchError && ['blocked_by_robots', 'rejected'].includes(failure.kind);
  throw errors.validation(
    isRefused
      ? `${domain} does not let other services read it, so we cannot write a true pitch from it.`
      : `We could not open ${domain}. Check the address.`,
  );
}

/**
 * Start a pitch to a company with no posting, or open the one the candidate has for the same
 * company and work. Every rule of a pitch holds: holds, reviews, daily and weekly limits.
 */
export async function writeToCompany(
  userId: number,
  input: unknown,
  options: { now?: Date; signal?: AbortSignal } = {},
): Promise<{ pitchId: number; created: boolean }> {
  const asked = readInput(directSchema, input);
  const now = options.now ?? new Date();
  if (!isPitchDraftingOn()) throw errors.conflict('Drafting pitches is switched off right now.');
  if (!(await getConfirmedProfile(userId))) {
    throw errors.validation(
      'Confirm your profile first. A pitch is written only from what you confirmed.',
    );
  }

  let companyId: number | null = null;
  let own: { name: string; domain: string } | null = null;
  if (asked.companyId !== null) {
    // A private company of somebody else's is no choice, and is not said to exist.
    const [company, standing] = await Promise.all([
      getCompany(asked.companyId),
      loadCompanyStanding(asked.companyId),
    ]);
    if (!company || !standing || standing.isPrivate) {
      throw errors.notFound('That company was not found.');
    }
    if (!standing.mayBeWrittenTo) throw errors.conflict(PITCH_ON_HOLD);
    companyId = company.id;
  } else {
    if (asked.company.length < 2) throw errors.validation('Add the company name.');
    const domain = asked.website ? websiteDomainOf(asked.website) : null;
    const known = await findCompanyToWriteTo({ name: asked.company, domain });
    if (known) {
      if (!known.mayBeWrittenTo) throw errors.conflict(PITCH_ON_HOLD);
      companyId = known.id;
    } else {
      if (!domain) {
        throw errors.validation('Add the company’s website. We read it to write your pitch.');
      }
      await assertReadable(domain, options.signal);
      own = { name: asked.company, domain };
    }
  }

  const roleId = await getDb().transaction(async (tx) => {
    const id =
      companyId ??
      (await savePrivateCompany(tx, {
        ownerUserId: userId,
        name: own?.name ?? '',
        domain: own?.domain ?? null,
        now,
      }));
    const role = await savePrivateRole(tx, {
      ownerUserId: userId,
      companyId: id,
      provider: 'direct',
      now,
      role: {
        externalId: createHash('sha256')
          .update(JSON.stringify([id, asked.work.toLowerCase()]))
          .digest('hex')
          .slice(0, 32),
        title: asked.work,
        locations: [],
        countryCode: null,
        isRemote: null,
        department: null,
        employmentType: null,
        descriptionText: '',
        applyUrl: '',
        postedAt: null,
        updatedAt: null,
        pay: null,
      },
    });
    if (role.created) {
      await recordAudit(
        {
          actorUserId: userId,
          action: 'company.written_to',
          subjectType: 'role',
          subjectId: role.roleId,
        },
        tx,
      );
    }
    return role.roleId;
  });
  return startPitch(userId, roleId, { now, sizeTier: asked.sizeTier });
}
