import { z } from 'zod';
import { recordAudit } from '@/lib/audit';
import { isSameCompanyName } from '@/lib/company-name';
import { errors } from '@/lib/errors';
import { enqueueUnique } from '@/lib/jobs/queue';
import { addCheckedWebsite, queueCompanyLogo, saveOwnFacts } from '@/modules/companies';
import { ROLES_CHANGED_JOB } from '@/modules/roles';
import type { HiringActor } from './access';
import { isPersonalOrDisposable, registrableDomain } from './domains';
import { keepFormerName } from './former-names';
import {
  askForReviewAgain,
  findCompanyByDomains,
  inTransaction,
  loadCompanyNames,
  lockCompany,
  lockKey,
  setCompanyIdentity,
} from './queries';
import { assertNotOnHold, lockActorCompany } from './standing';

/**
 * Put the company's website on record: the domain its people showed they work at, and no other.
 * False when it has one already. Not while the company is on hold.
 */
export async function addCompanyWebsite(actor: HiringActor): Promise<boolean> {
  await inTransaction(async (tx) => assertNotOnHold(await lockActorCompany(tx, actor)));
  return addCheckedWebsite(actor.companyId);
}

const BAD_WEBSITE = 'Give your website’s address, like example.com.';
/** Left out: it stays as it is. An empty website takes it off. */
const identitySchema = z.object({
  name: z
    .string()
    .transform((text) => text.replace(/\s+/g, ' ').trim())
    .pipe(z.string().min(1, 'Enter the company’s name.').max(200, 'Use a shorter name.'))
    .optional(),
  website: z
    .string()
    .max(500, BAD_WEBSITE)
    .transform((text, ctx) => {
      const typed = text.trim().toLowerCase();
      if (!typed) return null;
      const url = /^https?:\/\//.test(typed) ? typed : `https://${typed}`;
      const domain = URL.canParse(url) ? registrableDomain(new URL(url).hostname) : null;
      if (domain && !isPersonalOrDisposable(domain)) return domain;
      ctx.addIssue({ code: 'custom', message: BAD_WEBSITE });
      return z.NEVER;
    })
    .optional(),
});

/**
 * What the company says about itself, and the facts it corrects. Not while it is on hold.
 *
 * Its name and website are what Rolish reviewed it by, so a new one sends it back to be
 * reviewed. Not for the same name written another way, nor for the domain its people showed
 * they work at. A company Rolish listed itself is not renamed by its team.
 */
export async function saveCompanyFacts(
  actor: HiringActor,
  input: unknown,
): Promise<{ isBackInReview: boolean }> {
  const parsed = identitySchema.safeParse(input);
  if (!parsed.success) {
    throw errors.validation(parsed.error.issues[0]?.message ?? 'Check the company details.');
  }
  const { companyId } = actor;
  const done = await inTransaction(async (tx) => {
    // One at a time, as for a new company: two cannot take one name or one website.
    await lockKey(tx, 'company:new-name');
    assertNotOnHold(await lockActorCompany(tx, actor));
    const now = await lockCompany(tx, companyId);
    if (!now) throw errors.notFound('That company does not exist.');
    const { name = now.name, website = now.websiteDomain } = parsed.data;
    const isRenamed = name !== now.name;
    const isMoved = website !== now.websiteDomain;
    let isBackInReview = false;
    if (isRenamed || isMoved) {
      if (now.createdByUserId === null) {
        throw errors.forbidden(
          'Rolish listed your company itself. Write to us to change its name or website.',
        );
      }
      if (
        isRenamed &&
        (await loadCompanyNames(tx)).some(
          (other) => other.id !== companyId && isSameCompanyName(other.name, name),
        )
      ) {
        throw errors.conflict(
          'Another company on Rolish has that name. If it is yours too, write to us.',
        );
      }
      if (isMoved && website) {
        const owner = await findCompanyByDomains([website], tx);
        if (owner && owner.id !== companyId) {
          throw errors.conflict(
            'Another company on Rolish has that website. If it is yours too, write to us.',
          );
        }
      }
      await setCompanyIdentity(tx, companyId, { name, websiteDomain: website });
      const isNew =
        !isSameCompanyName(name, now.name) ||
        (isMoved && website !== null && website !== now.emailDomain);
      isBackInReview = isNew && now.reviewedAt !== null;
      if (isBackInReview) {
        await keepFormerName(tx, companyId, now, new Date());
        await askForReviewAgain(tx, companyId);
      }
      await recordAudit(
        {
          actorUserId: actor.userId,
          action: 'company.identity_changed',
          subjectType: 'company',
          subjectId: companyId,
          detail: {
            from: { name: now.name, website: now.websiteDomain },
            to: { name, website },
            isBackInReview,
          },
        },
        tx,
      );
    }
    await saveOwnFacts(companyId, input, tx);
    return { isBackInReview, isRenamed, isMoved };
  });
  if (done.isMoved) await queueCompanyLogo(companyId);
  if (done.isRenamed || done.isBackInReview) await enqueueUnique(ROLES_CHANGED_JOB);
  return { isBackInReview: done.isBackInReview };
}
