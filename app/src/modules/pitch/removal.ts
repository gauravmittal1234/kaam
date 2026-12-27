import { z } from 'zod';
import { errors } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import { domainSchema, emailSchema } from './address';
import {
  eraseCompanyPeople,
  eraseFoundRecipients,
  hideCompanyPeople,
  unsentPitchesWith,
  type Unwanted,
} from './company-people-queries';
import { voidApproval } from './documents';
import { regreet } from './greeting';
import { inTransaction, lockOwnPitch, updatePitch, upsertDoNotContact } from './queries';

/** People who must not be written to, and people who ask that nothing is kept about them. */

/** Out of every pitch that has not gone. What was sent stays: it is the candidate's own mail. */
async function takeOutOfPitches(unwanted: Unwanted, now: Date): Promise<number> {
  let changed = 0;
  for (const { pitchId, userId } of await unsentPitchesWith(unwanted)) {
    changed += await inTransaction(async (tx) => {
      const pitch = await lockOwnPitch(tx, userId, pitchId);
      if (pitch && (pitch.sentAt || pitch.sendLockedAt)) return 0;
      const rows = await eraseFoundRecipients(tx, pitchId, unwanted, now);
      if (pitch && rows > 0) {
        await regreet(tx, pitchId, pitch.sizeTier, now);
        await voidApproval(tx, pitch, now);
        await updatePitch(tx, pitchId, {});
      }
      return rows;
    });
  }
  return changed;
}

/**
 * Add an address or a whole domain to the do-not-contact list. Whoever the email finder had
 * found there is no longer shown or used. Adding it twice is harmless.
 */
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
  const now = new Date();
  const unwanted = { kind: input.kind, value: value.data };
  await upsertDoNotContact({ ...unwanted, reason: reason.data }, now);
  await hideCompanyPeople(unwanted, now);
  await takeOutOfPitches(unwanted, now);
}

/**
 * Somebody asks to be removed. What the email finder found about them is erased, and their
 * address goes on the do-not-contact list, which is what stops it from being found again.
 * Returns how many records were erased.
 */
export async function forgetPerson(email: string): Promise<{ erased: number }> {
  const address = emailSchema.safeParse(email);
  if (!address.success) throw errors.validation('Give the person’s full email address.');
  const now = new Date();
  const unwanted = { kind: 'address' as const, value: address.data };
  // The list first: a search that ends meanwhile cannot store them again.
  await upsertDoNotContact({ ...unwanted, reason: 'Asked to be removed' }, now);
  const erased = (await eraseCompanyPeople(address.data)) + (await takeOutOfPitches(unwanted, now));
  getLogger().info('people.forgotten', { erased });
  return { erased };
}
